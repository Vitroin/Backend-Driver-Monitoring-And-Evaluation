import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import type { TokenPair } from './token';
import { AuthService } from './auth.service';
import {
  acceptInvitationSchema,
  changePasswordSchema,
  forcedPasswordChangeSchema,
  forgotPasswordSchema,
  inviteUserSchema,
  loginSchema,
  refreshTokenSchema,
  registerDriverSchema,
  resetPasswordSchema,
  validateResetPasswordOtpSchema,
} from './dtos';
import {
  changePasswordDataSchema,
  LoginDataDto,
  loginDataSchema,
  registeredDriverSchema,
  UserResponseDto,
  userResponseSchema,
} from './response';
import type {
  AcceptInvitationDto,
  RegisterDriverDto,
  ChangePasswordDto,
  ForcedPasswordChangeDto,
  ForgotPasswordDto,
  InviteUserDto,
  LoginDto,
  RefreshTokenDto,
  ResetPasswordDto,
  ValidateResetPasswordOtpDto,
} from './dtos';
import { AllowedRoles, BaseResponseSchema, CurrentSession, CurrentUser, Public, idParamSchema } from '@common';
import type { DataResponseDto, IdParam, MessageResponseDto, RequestSession } from '@common';
import { UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { inspectInvitationSchema, type InspectInvitationDto } from './dtos/inspect-invitation.dto';
import { invitationResponseSchema, type InvitationResponseDto } from './response/invitation.response';

const messageResponse = BaseResponseSchema();

/** Per account, on routes that check a secret or send an email. See AppThrottlerGuard for the limit per address. */
const STRICT_THROTTLE = { default: { limit: 5, ttl: minutes(1) } };

/** Many people behind one address renew their sessions, and a refresh token is too long to guess. */
const REFRESH_THROTTLE = { address: { limit: 1000, ttl: minutes(1) } };

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiBearerAuth()
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @ApiOperation({ summary: 'User invitation' })
  @ApiResponse({ status: 201, description: 'User invited successfully' })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @Post('invite')
  async inviteUser(@Body({ schema: inviteUserSchema }) userData: InviteUserDto): Promise<MessageResponseDto> {
    await this.authService.inviteUser(userData);
    return { message: 'User invited successfully' };
  }

  @ApiOperation({
    summary: 'Log in with email and password',
    description:
      'When `passwordChangeRequired` is true, no tokens are issued: call POST /auth/forced-change-password with `passwordChangeToken`, then log in again.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(loginDataSchema) })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  @ApiResponse({ status: 403, description: 'Account is not active' })
  @ApiResponse({ status: 429, description: 'Too many requests from this client' })
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(STRICT_THROTTLE)
  @Post('login')
  login(@Body({ schema: loginSchema }) loginDto: LoginDto): Promise<DataResponseDto<LoginDataDto>> {
    return this.authService.login(loginDto);
  }

  @ApiOperation({ summary: 'Sign up as an independent driver, without an organization', description: 'Also signs in.' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(registeredDriverSchema) })
  @ApiResponse({ status: 409, description: 'The username or email is taken' })
  @ApiResponse({ status: 429, description: 'Too many requests from this client' })
  @Public()
  @Throttle(STRICT_THROTTLE)
  @Post('register')
  register(@Body({ schema: registerDriverSchema }) dto: RegisterDriverDto) {
    return this.authService.registerDriver(dto);
  }

  @ApiOperation({
    summary: 'Exchange a refresh token for a new token pair',
    description: 'The refresh token is single use. Reusing one revokes its whole session.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(changePasswordDataSchema) })
  @ApiResponse({ status: 401, description: 'Refresh token is invalid, expired or already used' })
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(REFRESH_THROTTLE)
  @Post('refresh')
  refresh(
    @Body({ schema: refreshTokenSchema }) refreshTokenDto: RefreshTokenDto,
  ): Promise<DataResponseDto<{ tokens: TokenPair }>> {
    return this.authService.refresh(refreshTokenDto);
  }

  @ApiOperation({ summary: 'Set a new password after a login that returned passwordChangeRequired' })
  @ApiResponse({ status: 200, standardSchema: messageResponse })
  @ApiResponse({ status: 401, description: 'Invalid or expired token' })
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(STRICT_THROTTLE)
  @Post('forced-change-password')
  completeForcedPasswordChange(
    @Body({ schema: forcedPasswordChangeSchema }) dto: ForcedPasswordChangeDto,
  ): Promise<MessageResponseDto> {
    return this.authService.completeForcedPasswordChange(dto);
  }

  @ApiOperation({ summary: 'Show who an invitation link is for, without using it' })
  @ApiResponse({ status: 200, standardSchema: invitationResponseSchema })
  @ApiResponse({ status: 404, description: 'Unknown, used or expired' })
  @Public()
  @HttpCode(HttpStatus.OK)
  // The normal limit: people reopen the link, and the token is too long to guess
  @Post('invitations/inspect')
  inspectInvitation(@Body({ schema: inspectInvitationSchema }) dto: InspectInvitationDto): Promise<InvitationResponseDto> {
    return this.authService.inspectInvitation(dto);
  }

  @ApiOperation({ summary: 'Activate an invited account by setting its password' })
  @ApiResponse({ status: 200, standardSchema: messageResponse })
  @ApiResponse({ status: 401, description: 'Invalid or expired token' })
  @ApiResponse({ status: 404, description: 'No pending invitation for this user' })
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(STRICT_THROTTLE)
  @Post('accept-invitation')
  acceptInvitation(@Body({ schema: acceptInvitationSchema }) dto: AcceptInvitationDto): Promise<MessageResponseDto> {
    return this.authService.acceptInvitation(dto);
  }

  @ApiOperation({
    summary: 'Email a password reset link',
    description:
      'Always returns 200, whether or not the account exists. Within 60 seconds of the last code for the same ' +
      'account no new email is sent (the earlier code stays valid), and the reply is the same.',
  })
  @ApiResponse({ status: 200, standardSchema: messageResponse })
  @ApiResponse({ status: 429, description: 'Too many requests from this client' })
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(STRICT_THROTTLE)
  @Post('forgot-password')
  forgotPassword(@Body({ schema: forgotPasswordSchema }) dto: ForgotPasswordDto): Promise<MessageResponseDto> {
    return this.authService.forgotPassword(dto);
  }

  @ApiOperation({
    summary: 'Set a new password using the token from a reset email',
    description: 'Ends every existing session of the user.',
  })
  @ApiResponse({ status: 200, standardSchema: messageResponse })
  @ApiResponse({ status: 401, description: 'Invalid or expired token' })
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(STRICT_THROTTLE)
  @Post('reset-password')
  resetPassword(@Body({ schema: resetPasswordSchema }) dto: ResetPasswordDto): Promise<MessageResponseDto> {
    return this.authService.resetPassword(dto);
  }

  @ApiOperation({
    summary: 'Validate a password reset OTP',
    description: 'Checks if the provided OTP is valid and not expired.',
  })
  @ApiResponse({ status: 200, standardSchema: messageResponse })
  @ApiResponse({ status: 401, description: 'Invalid or expired token' })
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle(STRICT_THROTTLE)
  @Post('reset-password/validate')
  validateResetPasswordOtp(
    @Body({ schema: validateResetPasswordOtpSchema }) dto: ValidateResetPasswordOtpDto,
  ): Promise<MessageResponseDto> {
    return this.authService.validateResetPasswordOtp(dto);
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change the logged in user password',
    description: 'Ends every other session and returns a new token pair. Super admins must also send `otp`.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(changePasswordDataSchema) })
  @ApiResponse({ status: 403, description: 'Current password is incorrect, or OTP missing/invalid' })
  @ApiResponse({ status: 429, description: 'Super admins: a new OTP was asked for within 60 seconds of the last one' })
  @Throttle(STRICT_THROTTLE)
  @Patch('change-password')
  changePassword(@Body({ schema: changePasswordSchema }) dto: ChangePasswordDto, @CurrentUser('id') userId: string) {
    return this.authService.changePassword(dto, userId);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Log out of the current session' })
  @ApiResponse({ status: 204, description: 'Logged out' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('logout')
  logout(@CurrentSession() session: RequestSession): Promise<void> {
    return this.authService.logout(session);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Log a user out of every device. Requires super admin role.' })
  @ApiResponse({ status: 200, standardSchema: messageResponse })
  @ApiResponse({ status: 404, description: 'User not found' })
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @Delete('users/:id/sessions')
  revokeUserSessions(@Param({ schema: idParamSchema }) { id }: IdParam): Promise<MessageResponseDto> {
    return this.authService.revokeUserSessions(id);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Return the logged in user' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(userResponseSchema) })
  @Get('me')
  getCurrentUser(@CurrentUser() user: UserDocument): Promise<DataResponseDto<UserResponseDto>> {
    return this.authService.getCurrentUser(user);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate a user: logs them out everywhere and blocks login' })
  @ApiResponse({ status: 200, standardSchema: messageResponse })
  @ApiResponse({ status: 400, description: 'Tried to deactivate yourself' })
  @ApiResponse({ status: 404, description: 'User not found, or is a super admin' })
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @HttpCode(HttpStatus.OK)
  @Patch('users/:id/deactivate')
  deactivateUser(
    @Param({ schema: idParamSchema }) { id }: IdParam,
    @CurrentUser('id') adminId: string,
  ): Promise<MessageResponseDto> {
    return this.authService.deactivateUser(id, adminId);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reactivate a deactivated user so they can log in again' })
  @ApiResponse({ status: 200, standardSchema: messageResponse })
  @ApiResponse({ status: 404, description: 'No deactivated user with this id' })
  @Patch('users/:id/activate')
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @HttpCode(HttpStatus.OK)
  reactivateUser(@Param({ schema: idParamSchema }) { id }: IdParam): Promise<MessageResponseDto> {
    return this.authService.reactivateUser(id);
  }
}
