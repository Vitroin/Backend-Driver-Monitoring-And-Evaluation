import { AllowedRoles, CurrentUser } from '@common';
import { DRIVER_LIST_VIEWERS, TRIP_VIEWERS } from '@modules/access';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { driverParamSchema, type DriverParam } from '../dtos/trips-query.dto';
import { eventsQuerySchema, tripsListQuerySchema, type EventsQueryDto, type TripsListQueryDto } from './trips-web.dto';
import { TripsWebService } from './trips-web.service';

// The lists of the web app's staff pages. They answer in the web app's shapes, without { message, data }.
// Drivers get their own data, staff with DRIVERS_VIEW the whole organization, other staff their assigned drivers.
@ApiBearerAuth()
@ApiResponse({ status: 403, description: 'Staff without TRIPS_VIEW' })
@ApiResponse({ status: 404, description: 'No such driver in your scope' })
@Controller()
export class TripsWebController {
  constructor(private readonly tripsWebService: TripsWebService) {}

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
}
