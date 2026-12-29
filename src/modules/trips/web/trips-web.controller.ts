import { AllowedRoles, CurrentUser } from '@common';
import { DRIVER_LIST_VIEWERS, TRIP_VIEWERS } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { driverParamSchema, type DriverParam } from '../dtos/trips-query.dto';
import { Types } from 'mongoose';
import { TripDetailsService } from './trip-details.service';
import {
  decisionSchema,
  eventsQuerySchema,
  reviewSchema,
  tripsListQuerySchema,
  type DecisionDto,
  type EventsQueryDto,
  type ReviewDto,
  type TripsListQueryDto,
} from './trips-web.dto';
import { TripsWebService } from './trips-web.service';

// The web app's trip pages. They answer in the web app's shapes, without { message, data }.
// Drivers get their own data, staff with DRIVERS_VIEW the whole organization, other staff their assigned drivers.
@ApiBearerAuth()
@ApiResponse({ status: 403, description: 'Staff without TRIPS_VIEW' })
@ApiResponse({ status: 404, description: 'No such driver in your scope' })
@Controller()
export class TripsWebController {
  constructor(
    private readonly tripsWebService: TripsWebService,
    private readonly tripDetailsService: TripDetailsService,
  ) {}

  @ApiOperation({ summary: 'Trips you can see, filtered, sorted and paginated: { data, meta }' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('trips')
  trips(@CurrentUser() viewer: UserDocument, @Query({ schema: tripsListQuerySchema }) query: TripsListQueryDto) {
    return this.tripsWebService.listTrips(viewer, query);
  }

  @ApiOperation({ summary: 'The incidents that cost points on trips you can see, most points first' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('events')
  events(@CurrentUser() viewer: UserDocument, @Query({ schema: eventsQuerySchema }) query: EventsQueryDto) {
    return this.tripsWebService.listEvents(viewer, query);
  }

  @ApiOperation({
    summary: 'The drivers the logged-in staff member can see, by name, with their scores',
    description: 'With DRIVERS_VIEW: every driver in the organization. Otherwise: only the drivers assigned to them.',
  })
  @AllowedRoles(DRIVER_LIST_VIEWERS)
  @Get('drivers')
  drivers(@CurrentUser() viewer: UserDocument) {
    return this.tripsWebService.listDrivers(viewer);
  }

  @ApiOperation({
    summary: 'One driver\'s scores: summary, history and points lost per incident type. "me" for drivers',
  })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('drivers/:driverId/scores')
  driverScores(@CurrentUser() viewer: UserDocument, @Param({ schema: driverParamSchema }) { driverId }: DriverParam) {
    return this.tripsWebService.driverProfile(viewer, driverId);
  }

  @ApiOperation({ summary: 'One trip' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('trips/:tripId')
  trip(@CurrentUser() viewer: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    return this.tripsWebService.getTrip(viewer, tripId);
  }

  @ApiOperation({ summary: 'All incidents of a trip, in the order they happened' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('trips/:tripId/events')
  tripEvents(@CurrentUser() viewer: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    return this.tripDetailsService.events(viewer, tripId);
  }

  @ApiOperation({ summary: 'The route on the map, with the speed at each point' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('trips/:tripId/route')
  tripRoute(@CurrentUser() viewer: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    return this.tripDetailsService.route(viewer, tripId);
  }

  @ApiOperation({ summary: 'Speed, acceleration, steering and distance ahead over the trip' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('trips/:tripId/signals')
  tripSignals(@CurrentUser() viewer: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    return this.tripDetailsService.signals(viewer, tripId);
  }

  @ApiOperation({ summary: 'The report of a completed trip' })
  @AllowedRoles(TRIP_VIEWERS)
  @Get('trips/:tripId/report')
  tripReport(@CurrentUser() viewer: UserDocument, @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId) {
    return this.tripDetailsService.report(viewer, tripId);
  }

  @ApiOperation({ summary: "A driving school's pass or fail on a completed trip (EVALUATIONS_MANAGE)" })
  @AllowedRoles(TRIP_VIEWERS)
  @Patch('trips/:tripId/decision')
  decide(
    @CurrentUser() viewer: UserDocument,
    @Param('tripId', ParseObjectIdPipe) tripId: Types.ObjectId,
    @Body({ schema: decisionSchema }) dto: DecisionDto,
  ) {
    return this.tripDetailsService.decide(viewer, tripId, dto);
  }

  @ApiOperation({ summary: 'Confirm an event or dismiss it as a false detection; the trip is scored again' })
  @AllowedRoles(TRIP_VIEWERS)
  @Patch('events/:id/review')
  review(
    @CurrentUser() viewer: UserDocument,
    @Param('id', ParseObjectIdPipe) eventId: Types.ObjectId,
    @Body({ schema: reviewSchema }) dto: ReviewDto,
  ) {
    return this.tripDetailsService.review(viewer, eventId, dto);
  }
}
