import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import type { UserDocument } from '@modules/users/user.model';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  incidentsListQuerySchema,
  tripsListQuerySchema,
  type IncidentsListQueryDto,
  type TripsListQueryDto,
} from './dtos/trips-query.dto';
import { TRIP_VIEWERS } from '@modules/access';
import { incidentsListSchema } from './response';
import { TripsService } from './trips.service';

// School- / fleet-wide lists over the viewer's DriverScope: drivers get their own data, staff with DRIVERS_VIEW
// the whole organization, other staff their assigned drivers. ?driverId= narrows to one driver in scope.
@ApiBearerAuth()
@AllowedRoles(TRIP_VIEWERS)
@ApiResponse({ status: 403, description: 'Staff without TRIPS_VIEW, or an insurance role' })
@ApiResponse({ status: 404, description: 'driverId given, but no such driver in your scope' })
@Controller()
export class ScopedListsController {
  constructor(private readonly tripsService: TripsService) {}

  @ApiOperation({ summary: 'Trips you can see, sorted and paginated, each with the driver name' })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema() })
  @Get('trips')
  trips(@CurrentUser() viewer: UserDocument, @Query({ schema: tripsListQuerySchema }) query: TripsListQueryDto) {
    return this.tripsService.listTrips(viewer, query);
  }

  @ApiOperation({
    summary: 'Incidents you can see (most points first), paginated, plus counts per type',
    description: 'Each with the driver name and review status. ?reviewStatus=pending gives the ones waiting for a review.',
  })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(incidentsListSchema) })
  @Get('incidents')
  incidents(
    @CurrentUser() viewer: UserDocument,
    @Query({ schema: incidentsListQuerySchema }) query: IncidentsListQueryDto,
  ) {
    return this.tripsService.listIncidents(viewer, query);
  }
}
