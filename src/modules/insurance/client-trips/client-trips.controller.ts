import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { PermissionsGuard, RequiredPermissions } from '@modules/access';
import { tripMapQuerySchema, type TripMapQueryDto } from '@modules/trips/trip-map/trip_map.dto';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { insuranceTripSchema } from '../progress/insurance-trip.response';
import { clientTripMapSchema } from './client-trip-map.response';
import { ClientTripsService } from './client-trips.service';

// The insurer reads the trips a client drove for it. The client's own side is MyInsuranceController.
@ApiBearerAuth()
@ApiParam({ name: 'clientId', type: String, example: '6ad24e609609bf3649c97cdf' })
@ApiResponse({ status: 401, description: 'Not logged in' })
@ApiResponse({ status: 403, description: 'Needs DRIVERS_VIEW, and a client who accepted and has not stopped' })
@UseGuards(PermissionsGuard)
@AllowedRoles([UserRole.INSURANCE_MANAGER, UserRole.INSURANCE_ANALYST])
@RequiredPermissions([Permission.DRIVERS_VIEW])
@Controller('insurance/clients/:clientId/trips')
export class ClientTripsController {
  constructor(private readonly clientTripsService: ClientTripsService) {}

  @ApiOperation({ summary: "The client's trips, newest first, including those that don't count" })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(insuranceTripSchema.array()) })
  @ApiResponse({ status: 404, description: 'Not one of our clients' })
  @Get()
  list(@CurrentUser() employee: UserDocument, @Param('clientId', ParseObjectIdPipe) clientId: Types.ObjectId) {
    return this.clientTripsService.list(employee, clientId);
  }

  @ApiOperation({ summary: 'One finished trip: route, incidents and timeline. No video' })
  @ApiParam({ name: 'tripId', type: String, example: '6ad24e609609bf3649c97cdf' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(clientTripMapSchema) })
  @ApiResponse({ status: 404, description: "Not one of our clients, or not this client's trip" })
  @ApiResponse({ status: 409, description: 'The trip is still being recorded or processed' })
  @Get(':tripId')
  getMap(
    @CurrentUser() employee: UserDocument,
    @Param('clientId', ParseObjectIdPipe) clientId: Types.ObjectId,
    @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId,
    @Query({ schema: tripMapQuerySchema }) query: TripMapQueryDto,
  ) {
    return this.clientTripsService.getMap(employee, clientId, tripId, query);
  }
}
