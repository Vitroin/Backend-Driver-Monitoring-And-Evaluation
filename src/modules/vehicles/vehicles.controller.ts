import { AllowedRoles, CurrentUser } from '@common';
import { Permission } from '@common/enums';
import { DRIVER_LIST_VIEWERS, PermissionsGuard, RequiredPermissions } from '@modules/access';
import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import {
  createVehicleSchema,
  updateVehicleSchema,
  vehiclesQuerySchema,
  type CreateVehicleDto,
  type UpdateVehicleDto,
  type VehiclesQueryDto,
} from './dtos';
import { VehiclesWebService } from './vehicles-web.service';
import { VehiclesService } from './vehicles.service';

// The organization's vehicles (driving schools and fleets). All their staff can read them, to pick one for a
// trip, in the web app's shape without { message, data }; changing them needs VEHICLES_MANAGE. Insurers and drivers get a 404.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@UseGuards(PermissionsGuard)
@AllowedRoles(DRIVER_LIST_VIEWERS)
@Controller('vehicles')
export class VehiclesController {
  constructor(
    private readonly vehiclesService: VehiclesService,
    private readonly vehiclesWebService: VehiclesWebService,
  ) {}

  @ApiOperation({ summary: "The organization's vehicles, by label" })
  @Get()
  async list(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Query({ schema: vehiclesQuerySchema }) query: VehiclesQueryDto,
  ) {
    const { data } = await this.vehiclesService.list(organizationId, query);
    return this.vehiclesWebService.describe(organizationId, data);
  }

  @ApiOperation({ summary: 'One vehicle' })
  @ApiParam({ name: 'vehicleId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 404, description: 'No such vehicle in your organization' })
  @Get(':vehicleId')
  async get(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Param('vehicleId', ParseObjectIdPipe) vehicleId: Types.ObjectId,
  ) {
    const { data } = await this.vehiclesService.get(organizationId, vehicleId);
    const [vehicle] = await this.vehiclesWebService.describe(organizationId, [data]);
    return vehicle;
  }

  @ApiOperation({ summary: 'Add a vehicle' })
  @ApiResponse({ status: 403, description: 'Needs VEHICLES_MANAGE' })
  @ApiResponse({ status: 409, description: 'Another vehicle already has this label or plate' })
  @RequiredPermissions([Permission.VEHICLES_MANAGE])
  @Post()
  async create(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Body({ schema: createVehicleSchema }) dto: CreateVehicleDto,
  ) {
    const { data } = await this.vehiclesService.create(organizationId, dto);
    const [vehicle] = await this.vehiclesWebService.describe(organizationId, [data]);
    return vehicle;
  }

  @ApiOperation({
    summary: "Change a vehicle's details or status",
    description: 'Only the fields sent are changed; null clears one. Set status to retired instead of deleting.',
  })
  @ApiParam({ name: 'vehicleId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 403, description: 'Needs VEHICLES_MANAGE' })
  @ApiResponse({ status: 404, description: 'No such vehicle in your organization' })
  @ApiResponse({ status: 409, description: 'Another vehicle already has this label or plate' })
  @RequiredPermissions([Permission.VEHICLES_MANAGE])
  @Patch(':vehicleId')
  async update(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Param('vehicleId', ParseObjectIdPipe) vehicleId: Types.ObjectId,
    @Body({ schema: updateVehicleSchema }) dto: UpdateVehicleDto,
  ) {
    const { data } = await this.vehiclesService.update(organizationId, vehicleId, dto);
    const [vehicle] = await this.vehiclesWebService.describe(organizationId, [data]);
    return vehicle;
  }
}
