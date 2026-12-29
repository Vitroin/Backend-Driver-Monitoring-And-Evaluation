import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse } from '@nestjs/swagger';
import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import type { DataResponseDto, MessageResponseDto } from '@common';
import { objectIdSchema } from '@common/types';
import { UsersService } from './users.service';
import { updateFullNameSchema, type UpdateFullNameDto } from './dto/update-full-name.dto';
import { updateProfileSchema, type UpdateProfileDto } from './dto/update-profile.dto';
import { profileResponseSchema, type ProfileResponseDto } from './response/profile.response';
import { fullNameResponseSchema, type FullNameResponseDto } from './response/full-name.response';
import { userListItemSchema } from './response/user-list.response';
import { UserRole } from '@common/enums';

// Every route here acts on the logged in user's own account, whatever their role
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiOperation({
    summary: 'Change the logged in user full name',
    description: 'The name shown to evaluators and in reports.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(fullNameResponseSchema) })
  @ApiResponse({ status: 400, description: 'Invalid full name' })
  @Patch('change/full-name')
  updateFullName(
    @CurrentUser('id') userId: string,
    @Body({ schema: updateFullNameSchema }) { fullName }: UpdateFullNameDto,
  ): Promise<DataResponseDto<FullNameResponseDto>> {
    return this.usersService.updateFullName(userId, fullName);
  }

  @ApiOperation({ summary: 'Change the logged in user name or language' })
  @ApiResponse({ status: 200, standardSchema: profileResponseSchema })
  @Patch('me')
  updateProfile(
    @CurrentUser('id') userId: string,
    @Body({ schema: updateProfileSchema }) dto: UpdateProfileDto,
  ): Promise<ProfileResponseDto> {
    return this.usersService.updateProfile(userId, dto);
  }

  //Todo A chain of events that happen that lets when the user is deleted, his data is deleted from the system to other users dynamically.
  @ApiOperation({
    summary: "Ask for the logged in user's account and data to be deleted",
    description: 'An administrator then deletes the data. Repeating the request keeps the first request date.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @HttpCode(HttpStatus.OK)
  @Post('me/deletion-request')
  requestDeletion(@CurrentUser('id') userId: string): Promise<MessageResponseDto> {
    return this.usersService.requestDeletion(userId);
  }

  @ApiOperation({
    summary: 'The organizations the logged in user is enrolled in',
    description: 'Returns the organization ids only.',
  })
  @ApiResponse({
    status: 200,
    standardSchema: objectIdSchema.meta({ example: '9f3175354c863c635b87ad30' }).array(),
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  @Get('me/organizations')
  enrolledOrganizations(@CurrentUser('id') userId: string) {
    return this.usersService.showEnrolledOrganizations(userId);
  }

  @ApiOperation({ summary: 'List every account with its organization, newest first' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(userListItemSchema.array()) })
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @Get('/getAllUsers')
  @ApiQuery({
    name: 'role',
    enum: UserRole,
    required: false,
    description: 'Filter users by role (optional)',
  })
  async getAllUsers(@Query('role') role?: UserRole) {
    return await this.usersService.findAllUsers(role);
  }
}
