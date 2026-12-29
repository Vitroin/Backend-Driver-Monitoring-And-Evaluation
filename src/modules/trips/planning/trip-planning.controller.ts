import { AllowedRoles, CurrentUser } from '@common';
import { Permission, UserRole } from '@common/enums';
import { DRIVER_LIST_VIEWERS, PermissionsGuard, RequiredPermissions, TRIP_VIEWERS } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { TripsWebService } from '../web/trips-web.service';
import {
  declareTripSchema,
  planTripSchema,
  updateDeclarationSchema,
  type DeclareTripDto,
  type PlanTripDto,
  type UpdateDeclarationDto,
} from './plan-trip.dto';
import { TripPlanningService } from './trip-planning.service';

// Every route answers with the trip as it is now, in the web app's shape
@ApiBearerAuth()
@ApiResponse({ status: 404, description: 'No such trip, or not visible to you' })
@ApiResponse({ status: 409, description: "Not possible in the trip's status" })
@Controller('trips')
export class TripPlanningController {
  constructor(
    private readonly planningService: TripPlanningService,
    private readonly tripsWebService: TripsWebService,
  ) {}

  @ApiOperation({
    summary: 'Plan a trip for a driver and a vehicle',
    description: "The speed limit is the vehicle's own, or the organization's if it has none.",
  })
  @UseGuards(PermissionsGuard)
  @AllowedRoles(DRIVER_LIST_VIEWERS)
  @RequiredPermissions([Permission.TRIPS_MANAGE])
  @Post()
  async plan(@CurrentUser() viewer: UserDocument, @Body({ schema: planTripSchema }) dto: PlanTripDto) {
    return this.tripsWebService.getTrip(viewer, await this.planningService.plan(viewer, dto));
  }

  @ApiOperation({ summary: "A fleet driver's open trips: planned and recording" })
  @AllowedRoles([UserRole.DRIVER])
  @Get('driver-tasks')
  async tasks(@CurrentUser() driver: UserDocument) {
    return this.tripsWebService.findTrips(driver, await this.planningService.taskFilter(driver));
  }

  @ApiOperation({ summary: 'A fleet driver declares the trip they are about to drive' })
  @AllowedRoles([UserRole.DRIVER])
  @Post('declare')
  async declare(@CurrentUser() driver: UserDocument, @Body({ schema: declareTripSchema }) dto: DeclareTripDto) {
    return this.tripsWebService.getTrip(driver, await this.planningService.declare(driver, dto));
  }

  @ApiOperation({ summary: 'The driver confirms or corrects the job of their trip' })
  @AllowedRoles([UserRole.DRIVER])
  @Patch(':tripId/declaration')
  async updateDeclaration(
    @CurrentUser() driver: UserDocument,
    @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId,
    @Body({ schema: updateDeclarationSchema }) dto: UpdateDeclarationDto,
  ) {
    await this.planningService.updateDeclaration(driver, tripId, dto);
    return this.tripsWebService.getTrip(driver, tripId);
  }

  @ApiOperation({ summary: 'Start recording a planned trip: its driver, or staff with TRIPS_MANAGE' })
  @AllowedRoles(TRIP_VIEWERS)
  @HttpCode(200)
  @Post(':tripId/start')
  async start(@CurrentUser() viewer: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    await this.planningService.start(viewer, tripId);
    return this.tripsWebService.getTrip(viewer, tripId);
  }

  @ApiOperation({
    summary: 'Stop recording',
    description: 'The trip then waits for the rest of its data (telemetry:complete).',
  })
  @AllowedRoles(TRIP_VIEWERS)
  @HttpCode(200)
  @Post(':tripId/stop')
  async stop(@CurrentUser() viewer: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    await this.planningService.stop(viewer, tripId);
    return this.tripsWebService.getTrip(viewer, tripId);
  }

  @ApiOperation({ summary: 'Cancel a planned trip: staff, or the driver of a trip they declared' })
  @AllowedRoles(TRIP_VIEWERS)
  @HttpCode(200)
  @Post(':tripId/cancel')
  async cancel(@CurrentUser() viewer: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    await this.planningService.cancel(viewer, tripId);
    return this.tripsWebService.getTrip(viewer, tripId);
  }
}
