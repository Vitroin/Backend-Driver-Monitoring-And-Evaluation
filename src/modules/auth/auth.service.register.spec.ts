import { UserRole } from '@common/enums';
import { ConflictException } from '@nestjs/common';
import { mongo } from 'mongoose';
import { buildUser } from '../../../test/factories/user.factory';
import { AuthService } from './auth.service';
import { registerDriverSchema } from './dtos';

describe('AuthService.registerDriver', () => {
  const dto = { fullName: 'Mona Saleh', email: 'mona@example.com', username: 'mona', password: 'a long password' };
  const users = { createIndependentDriver: vi.fn() };
  const tokens = { issueTokens: vi.fn() };
  const factory = { toUserResponse: vi.fn() };
  const service = new AuthService(
    tokens as never,
    users as never,
    { hashPassword: async () => 'hash' } as never,
    {} as never,
    {} as never,
    factory as never,
    {} as never,
  );
  beforeEach(() => vi.resetAllMocks());

  it('stores only the hash of the password, and signs in', async () => {
    const user = buildUser({ role: UserRole.INDEPENDENT_DRIVER, organization: undefined });
    users.createIndependentDriver.mockResolvedValue(user);
    tokens.issueTokens.mockResolvedValue('tokens');
    await expect(service.registerDriver(dto)).resolves.toMatchObject({ data: { tokens: 'tokens' } });
    const { password: _, ...fields } = dto;
    expect(users.createIndependentDriver).toHaveBeenCalledWith(fields, 'hash');
    expect(factory.toUserResponse).toHaveBeenCalledWith(user, null);
  });

  it.each([
    ['username', 'Username already exists'],
    ['email', 'Email already exists'],
  ])('says when the %s is taken', async (field, message) => {
    users.createIndependentDriver.mockRejectedValue(
      new mongo.MongoServerError({ code: 11000, keyPattern: { [field]: 1 } }),
    );
    await expect(service.registerDriver(dto)).rejects.toThrow(new ConflictException(message));
  });

  describe('registerDriverSchema', () => {
    const accepts = (changes: object) => registerDriverSchema.safeParse({ ...dto, ...changes }).success;

    it('lets nobody choose their own role or organization', () => {
      expect(accepts({})).toBe(true);
      expect(accepts({ role: UserRole.SUPER_ADMIN })).toBe(false);
      expect(accepts({ organization: 'x' })).toBe(false);
    });

    it('checks the username and the password', () => {
      expect(accepts({ username: 'منى.صالح-1' })).toBe(true);
      expect(accepts({ username: 'mona saleh' })).toBe(false);
      expect(accepts({ username: '<b>' })).toBe(false);
      expect(accepts({ password: 'short' })).toBe(false);
    });
  });
});
