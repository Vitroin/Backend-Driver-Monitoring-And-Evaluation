import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { Permission } from '@common/enums';
import { DRIVER_LIST_VIEWERS, PermissionsGuard, RequiredPermissions } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Delete, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { planTripSchema, updatePlannedTripSchema, type PlanTripDto, type UpdatePlannedTripDto } from './dtos';
import { plannedTripSchema } from './planned-trip.response';
import { TripPlanningService } from './trip-planning.service';

// Planning trips (driving schools and fleets). Not in TripsController, which is driver-only.
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Not logged in' })
@ApiResponse({ status: 403, description: 'Needs TRIPS_MANAGE' })
@UseGuards(PermissionsGuard)
@AllowedRoles(DRIVER_LIST_VIEWERS)
@RequiredPermissions([Permission.TRIPS_MANAGE])
@Controller('trips')
export class TripPlanningController {
  constructor(private readonly planningService: TripPlanningService) {}

  @ApiOperation({
    summary: 'Plan a trip for a driver and a vehicle',
    description: "The speed limit is the vehicle's own, or the organization's if it has none.",
  })
  @ApiResponse({ status: 201, standardSchema: BaseResponseSchema(plannedTripSchema) })
  @ApiResponse({ status: 422, description: 'Driver or vehicle not found or not usable, or the trip breaks a safety rule (the message lists each one)' })
  @Post()
  plan(@CurrentUser() viewer: UserDocument, @Body({ schema: planTripSchema }) dto: PlanTripDto) {
    return this.planningService.plan(viewer, dto);
  }

  @ApiOperation({ summary: "Change a planned trip's driver, vehicle, start time or cargo" })
  @ApiParam({ name: 'tripId', type: String, example: '9f3175354c863c635b87ad30' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(plannedTripSchema) })
  @ApiResponse({ status: 404, description: 'Trip not found, or not visible to the logged-in user' })
  @ApiResponse({ status: 409, description: 'The trip has already started' })
  @ApiResponse({ status: 422, description: 'Driver or vehicle not found or not usable, or the trip breaks a safety rule (the message lists each one)' })
  @Patch(':tripId')
  update(
    @CurrentUser() viewer: UserDocument,
    @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId,
    @Body({ schema: updatePlannedTripSchema }) dto: UpdatePlannedTripDto,
  ) {
    return this.planningService.update(viewer, tripId, dto);
  }

  @ApiOperation({ summary: 'Cancel a planned trip (it is deleted)' })
  @ApiParam({ name: 'tripId', type: String, example: '9f3175354c863c635b87ad30' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @ApiResponse({ status: 404, description: 'Trip not found, or not visible to the logged-in user' })
  @ApiResponse({ status: 409, description: 'The trip has already started' })
  @Delete(':tripId')
  cancel(@CurrentUser() viewer: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    return this.planningService.cancel(viewer, tripId);
  }
}
