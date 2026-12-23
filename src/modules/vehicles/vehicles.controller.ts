import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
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
import { vehicleResponseSchema } from './response';
import { VehiclesService } from './vehicles.service';

// The organization's vehicles (driving schools and fleets). All their staff can read them, to pick one for a
// trip; changing them needs VEHICLES_MANAGE. Insurers and drivers get a 404.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@UseGuards(PermissionsGuard)
@AllowedRoles(DRIVER_LIST_VIEWERS)
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehiclesService: VehiclesService) {}

  @ApiOperation({ summary: "The organization's vehicles, by label" })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(vehicleResponseSchema.array()) })
  @Get()
  list(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Query({ schema: vehiclesQuerySchema }) query: VehiclesQueryDto,
  ) {
    return this.vehiclesService.list(organizationId, query);
  }

  @ApiOperation({ summary: 'One vehicle' })
  @ApiParam({ name: 'vehicleId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(vehicleResponseSchema) })
  @ApiResponse({ status: 404, description: 'No such vehicle in your organization' })
  @Get(':vehicleId')
  get(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Param('vehicleId', ParseObjectIdPipe) vehicleId: Types.ObjectId,
  ) {
    return this.vehiclesService.get(organizationId, vehicleId);
  }

  @ApiOperation({ summary: 'Add a vehicle' })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(vehicleResponseSchema) })
  @ApiResponse({ status: 403, description: 'Needs VEHICLES_MANAGE' })
  @ApiResponse({ status: 409, description: 'Another vehicle already has this label or plate' })
  @RequiredPermissions([Permission.VEHICLES_MANAGE])
  @Post()
  create(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Body({ schema: createVehicleSchema }) dto: CreateVehicleDto,
  ) {
    return this.vehiclesService.create(organizationId, dto);
  }

  @ApiOperation({
    summary: "Change a vehicle's details or status",
    description: 'Only the fields sent are changed; null clears one. Set status to retired instead of deleting.',
  })
  @ApiParam({ name: 'vehicleId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(vehicleResponseSchema) })
  @ApiResponse({ status: 403, description: 'Needs VEHICLES_MANAGE' })
  @ApiResponse({ status: 404, description: 'No such vehicle in your organization' })
  @ApiResponse({ status: 409, description: 'Another vehicle already has this label or plate' })
  @RequiredPermissions([Permission.VEHICLES_MANAGE])
  @Patch(':vehicleId')
  update(
    @CurrentUser('organization') organizationId: Types.ObjectId | undefined,
    @Param('vehicleId', ParseObjectIdPipe) vehicleId: Types.ObjectId,
    @Body({ schema: updateVehicleSchema }) dto: UpdateVehicleDto,
  ) {
    return this.vehiclesService.update(organizationId, vehicleId, dto);
  }
}
