import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { minutes, Throttle } from '@nestjs/throttler';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { OrganizationsService } from './organizations.service';
import {
  createdOrganizationResponseSchema,
  employeeInvitedResponseSchema,
  employeeResponseSchema,
  organizationListResponseSchema,
} from './response';
import { AllowedRoles, BaseResponseSchema, CurrentUser, Public } from '@common';
import { Permission, UserRole } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import {
  type ChangeOwnerDto,
  changeOwnerSchema,
  type CreateOrganizationDto,
  CreateOrganizationSchema,
  type InviteEmployeeDto,
  InviteEmployeeSchema,
  inviteOwnEmployeeSchema,
  type InviteOwnEmployeeDto,
  updateEmployeeSchema,
  type UpdateEmployeeDto,
  type UpdateEmployeePermissionsDto,
  registerOrganizationSchema,
  type RegisterOrganizationDto,
  type UpdateSettingsDto,
  updateEmployeePermissionsSchema,
  updateSettingsSchema,
} from './dtos';
import { organizationSummarySchema, type OrganizationSummaryDto } from './response/organization-summary.response';

@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @ApiBearerAuth()
  @ApiOperation({ summary: 'List every organization with its owner and how many people it has' })
  @ApiResponse({ status: 200, standardSchema: organizationSummarySchema.array() })
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @Get()
  listOrganizations(): Promise<OrganizationSummaryDto[]> {
    return this.organizationsService.listOrganizations();
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create an organization and invite its owner by email' })
  @ApiResponse({ status: 201, standardSchema: organizationSummarySchema })
  @ApiResponse({ status: 409, description: 'An organization of this type already has this name' })
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @Post()
  registerOrganization(
    @Body({ schema: registerOrganizationSchema }) dto: RegisterOrganizationDto,
  ): Promise<OrganizationSummaryDto> {
    return this.organizationsService.registerOrganization(dto);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Email the owner a new activation link' })
  @ApiParam({ name: 'organizationId', type: String, example: '9f3175354c863c635b87ad30' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 409, description: 'The owner has already activated their account' })
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @Post(':organizationId/owner/invitation')
  resendOwnerInvitation(@Param('organizationId', ParseObjectIdPipe) organizationId: Types.ObjectId) {
    return this.organizationsService.resendOwnerInvitation(organizationId);
  }

  @ApiOperation({
    summary: 'List all organizations',
    description: 'Each organization with its name, type, owner id and creation date, sorted by name.',
  })
  @ApiResponse({ status: 200, standardSchema: organizationListResponseSchema })
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @Get('/getAllOrganizations')
  async getAllOrganizations() {
    return await this.organizationsService.findAllOrganizations();
  }

  @ApiBearerAuth()
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @ApiOperation({
    summary: 'Create an organization and invite its owner',
    description:
      'Creates the organization and a new user as its owner, with a role that depends on the organization type. The owner is emailed a link to set their password.',
  })
  @ApiResponse({ status: 201, standardSchema: createdOrganizationResponseSchema })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 401, description: 'Not logged in' })
  @ApiResponse({ status: 404, description: 'Not a super admin (hidden as not found)' })
  @ApiResponse({ status: 409, description: 'An organization of this type already has this name' })
  @Post('/createOrganization')
  async createOrganization(@Body({ schema: CreateOrganizationSchema }) dto: CreateOrganizationDto) {
    // Implement the logic to create an organization here
    return await this.organizationsService.createOrganization(dto);
  }

  @ApiBearerAuth()
  @AllowedRoles([
    UserRole.SUPER_ADMIN,
    UserRole.SCHOOL_ADMINISTRATOR,
    UserRole.FLEET_MANAGER,
    UserRole.INSURANCE_MANAGER,
  ])
  @ApiOperation({
    summary: 'Invite an employee into an organization',
    description:
      'A super admin can invite into any organization; an owner (school administrator, fleet manager, insurance manager) only into their own. Creates a new user in the organization, with a role that depends on the organization type: driver instructor for a driving school, fleet analyst for a fleet company, insurance analyst for an insurance company. The employee is emailed a link to set their password.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: '9f3175354c863c635b87ad30' })
  @ApiResponse({ status: 201, standardSchema: employeeInvitedResponseSchema })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 401, description: 'Not logged in' })
  @ApiResponse({ status: 404, description: 'Organization not found, or not owned by the logged in user' })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  @Post('/:organizationId/employees')
  async inviteEmployee(
    @Param('organizationId', ParseObjectIdPipe) organizationId: Types.ObjectId,
    @Body({ schema: InviteEmployeeSchema }) dto: InviteEmployeeDto,
    @CurrentUser() inviter: UserDocument,
  ) {
    return await this.organizationsService.inviteEmployee(organizationId.toString(), inviter, dto);
  }

  @ApiBearerAuth()
  @AllowedRoles([UserRole.SUPER_ADMIN])
  @ApiOperation({
    summary: 'Give an organization a new owner',
    description:
      'The email of one of its employees, or of someone new, who is invited. The old owner loses the role and is deactivated. For an owner who has not activated yet, sends the invitation again.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: '9f3175354c863c635b87ad30' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'No such organization, or not a super admin (hidden as not found)' })
  @ApiResponse({ status: 409, description: 'This user is already the owner' })
  @ApiResponse({ status: 422, description: 'The email belongs to a driver or a deactivated employee' })
  @Put(':organizationId/owner')
  changeOwner(
    @Param('organizationId', ParseObjectIdPipe) organizationId: Types.ObjectId,
    @CurrentUser('id') adminId: string,
    @Body({ schema: changeOwnerSchema }) dto: ChangeOwnerDto,
  ) {
    return this.organizationsService.changeOwner(organizationId, adminId, dto);
  }

  @ApiBearerAuth()
  @Get('me')
  getMine(@CurrentUser('organization') organizationId: Types.ObjectId) {
    return this.organizationsService.getProfile(organizationId);
  }

  @ApiBearerAuth()
  @UseGuards(PermissionsGuard)
  @RequiredPermissions([Permission.EMPLOYEES_MANAGE])
  @ApiOperation({
    summary: "The logged-in user's organization's employees",
    description:
      'Instructors (driving school) or analysts (fleet, insurance), by name, with their status and permissions. The owner and drivers are not included. Deactivated and not-yet-activated employees are included.',
  })
  @ApiResponse({ status: 200, standardSchema: employeeResponseSchema.array() })
  @ApiResponse({ status: 403, description: 'Needs EMPLOYEES_MANAGE' })
  @ApiResponse({ status: 404, description: 'The logged-in user has no organization' })
  @Get('me/employees')
  listEmployees(@CurrentUser('organization') organizationId: Types.ObjectId | undefined) {
    return this.organizationsService.listEmployees(organizationId);
  }

  @ApiBearerAuth()
  @UseGuards(PermissionsGuard)
  @RequiredPermissions([Permission.EMPLOYEES_MANAGE])
  @ApiOperation({ summary: "Invite an employee into the logged-in user's organization; they are emailed a setup link" })
  @ApiResponse({ status: 201, standardSchema: employeeResponseSchema })
  @ApiResponse({ status: 403, description: 'Needs EMPLOYEES_MANAGE, or grants a permission you do not hold' })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  @Post('me/employees')
  inviteOwnEmployee(
    @CurrentUser() editor: UserDocument,
    @Body({ schema: inviteOwnEmployeeSchema }) dto: InviteOwnEmployeeDto,
  ) {
    return this.organizationsService.inviteOwnEmployee(editor, dto);
  }

  @ApiBearerAuth()
  @UseGuards(PermissionsGuard)
  @RequiredPermissions([Permission.EMPLOYEES_MANAGE])
  @ApiOperation({ summary: "Change an employee's name, permissions or access" })
  @ApiParam({ name: 'employeeId', type: String, example: '665f1c2e8b3e4a1d2c9f0a13' })
  @ApiResponse({ status: 200, standardSchema: employeeResponseSchema })
  @ApiResponse({
    status: 403,
    description: 'Needs EMPLOYEES_MANAGE, goes beyond your own permissions, or edits yourself',
  })
  @ApiResponse({ status: 404, description: 'No such employee in your organization' })
  @ApiResponse({ status: 422, description: 'The employee has not activated their account yet' })
  @Patch('me/employees/:employeeId')
  updateEmployee(
    @CurrentUser() editor: UserDocument,
    @Param('employeeId', ParseObjectIdPipe) employeeId: Types.ObjectId,
    @Body({ schema: updateEmployeeSchema }) dto: UpdateEmployeeDto,
  ) {
    return this.organizationsService.updateEmployee(editor, employeeId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(PermissionsGuard)
  @RequiredPermissions([Permission.EMPLOYEES_MANAGE])
  @ApiOperation({ summary: 'Remove an employee for good; past reviews keep their name' })
  @ApiParam({ name: 'employeeId', type: String, example: '665f1c2e8b3e4a1d2c9f0a13' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 404, description: 'No such employee in your organization' })
  @HttpCode(204)
  @Delete('me/employees/:employeeId')
  removeEmployee(
    @CurrentUser() editor: UserDocument,
    @Param('employeeId', ParseObjectIdPipe) employeeId: Types.ObjectId,
  ) {
    return this.organizationsService.removeEmployee(editor, employeeId);
  }

  @ApiBearerAuth()
  @UseGuards(PermissionsGuard)
  @RequiredPermissions([Permission.EMPLOYEES_MANAGE])
  @ApiOperation({
    summary: "Replace an employee's permissions",
    description:
      "Sends the complete new list; implied permissions are added and ones the organization type does not offer are dropped. You may only add or remove permissions you hold yourself, and cannot change your own. Takes effect on the employee's next request.",
  })
  @ApiParam({ name: 'employeeId', type: String, example: '665f1c2e8b3e4a1d2c9f0a13' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 400, description: 'Invalid permission name' })
  @ApiResponse({
    status: 403,
    description: 'Needs EMPLOYEES_MANAGE, changes a permission you do not hold, or edits yourself',
  })
  @ApiResponse({ status: 404, description: 'No such employee in your organization' })
  @Put('me/employees/:employeeId/permissions')
  updateEmployeePermissions(
    @CurrentUser() editor: UserDocument,
    @Param('employeeId', ParseObjectIdPipe) employeeId: Types.ObjectId,
    @Body({ schema: updateEmployeePermissionsSchema }) dto: UpdateEmployeePermissionsDto,
  ) {
    return this.organizationsService.updateEmployeePermissions(editor, employeeId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(PermissionsGuard)
  @RequiredPermissions([Permission.EMPLOYEES_MANAGE])
  @Throttle({ default: { limit: 5, ttl: minutes(1) } })
  @ApiOperation({
    summary: 'Resend an employee their activation email',
    description:
      'For an employee who was invited but never activated their account (status waiting_for_activation). Sends a new link, valid for 8 hours; earlier links stay valid until they expire.',
  })
  @ApiParam({ name: 'employeeId', type: String, example: '665f1c2e8b3e4a1d2c9f0a13' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 403, description: 'Needs EMPLOYEES_MANAGE' })
  @ApiResponse({ status: 404, description: 'No such employee in your organization' })
  @ApiResponse({ status: 409, description: 'The employee has already activated their account' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  @HttpCode(200)
  @Post('me/employees/:employeeId/invitation')
  resendEmployeeInvitation(
    @CurrentUser() editor: UserDocument,
    @Param('employeeId', ParseObjectIdPipe) employeeId: Types.ObjectId,
  ) {
    return this.organizationsService.resendEmployeeInvitation(editor, employeeId);
  }

  @ApiBearerAuth()
  @UseGuards(PermissionsGuard)
  @RequiredPermissions([Permission.SETTINGS_MANAGE])
  @Patch('me/settings')
  updateSettings(
    @CurrentUser('organization') organizationId: Types.ObjectId,
    @Body({ schema: updateSettingsSchema }) dto: UpdateSettingsDto,
  ) {
    return this.organizationsService.updateSettings(organizationId, dto);
  }
}
