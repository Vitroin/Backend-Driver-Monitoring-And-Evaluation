import { UserStatus } from '@common/enums';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { OtpCooldownException, OtpPurpose } from './otp';

describe('AuthService: password reset', () => {
  const usersService = { findByUsername: vi.fn() };
  const otpService = { issue: vi.fn(), verify: vi.fn() };
  const authMailService = { sendResetPasswordEmail: vi.fn() };
  const service = new AuthService(
    {} as never, usersService as never, {} as never, otpService as never, {} as never, {} as never, authMailService as never,
  );

  const reply = { message: 'If an account exists for this username, a password reset code has been sent to its email.' };
  const user = { id: 'user-1', email: 'a@b.dev', status: UserStatus.ACTIVE };

  beforeEach(() => vi.clearAllMocks());

  describe('forgotPassword', () => {
    it('emails a code to an active user', async () => {
      usersService.findByUsername.mockResolvedValue(user);
      otpService.issue.mockResolvedValue('123456');
      await expect(service.forgotPassword({ username: 'a' })).resolves.toEqual(reply);
      expect(otpService.issue).toHaveBeenCalledWith(OtpPurpose.RESET_PASSWORD, 'user-1');
      expect(authMailService.sendResetPasswordEmail).toHaveBeenCalledWith('a@b.dev', '123456');
    });

    it('within the resend cooldown, sends nothing but gives the same reply (no 429 that would reveal the account)', async () => {
      usersService.findByUsername.mockResolvedValue(user);
      otpService.issue.mockRejectedValue(new OtpCooldownException(42));
      await expect(service.forgotPassword({ username: 'a' })).resolves.toEqual(reply);
      expect(authMailService.sendResetPasswordEmail).not.toHaveBeenCalled();
    });

    it('gives the same reply for an unknown or inactive user without issuing a code', async () => {
      usersService.findByUsername.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...user, status: UserStatus.INACTIVE });
      await expect(service.forgotPassword({ username: 'x' })).resolves.toEqual(reply);
      await expect(service.forgotPassword({ username: 'y' })).resolves.toEqual(reply);
      expect(otpService.issue).not.toHaveBeenCalled();
    });

    it('still fails loudly on other errors', async () => {
      usersService.findByUsername.mockResolvedValue(user);
      otpService.issue.mockRejectedValue(new Error('redis down'));
      await expect(service.forgotPassword({ username: 'a' })).rejects.toThrow('redis down');
    });
  });

  describe('validateResetPasswordOtp / resetPassword', () => {
    it('validate only checks the code; reset uses it up', async () => {
      usersService.findByUsername.mockResolvedValue(user);
      otpService.verify.mockResolvedValue(true);
      await service.validateResetPasswordOtp({ username: 'a', otp: '123456' });
      expect(otpService.verify).toHaveBeenLastCalledWith(OtpPurpose.RESET_PASSWORD, 'user-1', '123456', { consume: false });

      const replace = vi.fn().mockResolvedValue(undefined);
      (service as unknown as { replacePassword: typeof replace }).replacePassword = replace;
      await service.resetPassword({ username: 'a', otp: '123456', newPassword: 'Xx!12345678', confirmPassword: 'Xx!12345678' });
      expect(otpService.verify).toHaveBeenLastCalledWith(OtpPurpose.RESET_PASSWORD, 'user-1', '123456');
      expect(replace).toHaveBeenCalledWith('user-1', 'Xx!12345678');
    });
  });
});
