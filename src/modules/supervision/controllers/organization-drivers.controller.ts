import { BaseResponseSchema, CurrentUser } from '@common';
import { Permission } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { minutes, Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { registerDriverSchema, type RegisterDriverDto, updateDriverSchema, type UpdateDriverDto } from '../dtos';
import { registeredDriverSchema } from '../registered-driver.response';
import { SupervisionService } from '../supervision.service';

// The organization's driver registry. It lives in SupervisionModule, not OrganizationsModule,
// because registering can assign an instructor, and SupervisionModule already imports OrganizationsModule
// (the other way round would make the two modules import each other).
@ApiBearerAuth()
@UseGuards(PermissionsGuard)
@RequiredPermissions([Permission.DRIVERS_MANAGE])
@Controller('organizations/me/drivers')
export class OrganizationDriversController {
  constructor(
    private readonly supervisionService: SupervisionService,
    private readonly organizationsService: OrganizationsService,
  ) {}

  @ApiOperation({
    summary: "The logged-in user's organization's drivers (trainees), by name",
    description: 'Driving schools: each trainee with their one instructor (or null). Fleets: each driver with their managers.',
  })
  @ApiResponse({ status: 200, standardSchema: registeredDriverSchema.array() })
  @ApiResponse({ status: 403, description: 'Needs DRIVERS_MANAGE; insurance companies have no driver registry' })
  @Get()
  list(@CurrentUser('organization') organizationId: Types.ObjectId | undefined) {
    return this.supervisionService.listDrivers(requireOrganization(organizationId));
  }

  @ApiOperation({
    summary: "Register a driver (trainee) in the logged-in user's organization and email a setup link",
    description: 'Driving schools can set the instructor (instructorId); fleets their qualification and managers (fleet).',
  })
  @ApiResponse({ status: 201, standardSchema: registeredDriverSchema })
  @ApiResponse({ status: 403, description: 'Needs DRIVERS_MANAGE; insurance companies have no driver registry' })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  @ApiResponse({ status: 422, description: 'Instructor or manager not found or deactivated, or given in the wrong type of organization' })
  @Post()
  register(
    @CurrentUser('organization') organizationId: Types.ObjectId,
    @Body({ schema: registerDriverSchema }) dto: RegisterDriverDto,
  ) {
    return this.supervisionService.registerDriver(organizationId, dto);
  }

  @ApiOperation({ summary: "Change a driver's name, access, instructor (driving schools), or qualification and managers (fleets)" })
  @ApiParam({ name: 'driverId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: registeredDriverSchema })
  @ApiResponse({ status: 404, description: 'Driver not found in this organization' })
  @Patch(':driverId')
  update(
    @CurrentUser('_id') editorId: Types.ObjectId,
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Param('driverId', ParseObjectIdPipe) driverId: Types.ObjectId,
    @Body({ schema: updateDriverSchema }) dto: UpdateDriverDto,
  ) {
    return this.supervisionService.updateDriver(editorId, requireOrganization(organizationId), driverId, dto);
  }

  @ApiOperation({ summary: 'Email a new account setup link to a driver who has not activated yet' })
  @ApiParam({ name: 'driverId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Driver not found in this organization' })
  @ApiResponse({ status: 409, description: 'The driver has already activated their account' })
  @Throttle({ default: { limit: 5, ttl: minutes(1) } })
  @HttpCode(200)
  @Post(':driverId/invitation')
  resendInvitation(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Param('driverId', ParseObjectIdPipe) driverId: Types.ObjectId,
  ) {
    return this.organizationsService.resendDriverInvitation(organizationId, driverId);
  }
}
