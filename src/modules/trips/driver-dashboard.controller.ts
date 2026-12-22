import { AllowedRoles, BaseResponseSchema, CurrentUser } from '@common';
import type { UserDocument } from '@modules/users/user.model';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { myIncidentsQuerySchema, type MyIncidentsQueryDto } from '@modules/incidents/dtos/my-incidents.query';
import { incidentsOverviewSchema } from '@modules/incidents/response/incidents-overall.response';
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { driverParamSchema, type DriverParam } from './dtos/trips-query.dto';
import { tripsFilterSchema, type TripsFilterDto } from './dtos/trips-filter.dto';
import { TRIP_VIEWERS } from '@modules/access';
import { filteredTripsPageSchema, tripTotalsSchema } from './response';
import { TripsService } from './trips.service';

// One driver's dashboard data, for the driver ("me") or for staff whose scope includes the driver.
// Every route first resolves the driver (404 if not visible), then reuses the driver dashboard's queries.
@ApiBearerAuth()
@AllowedRoles(TRIP_VIEWERS)
@ApiParam({ name: 'driverId', type: String, description: '"me" (drivers only) or a driver id', example: 'me' })
@ApiResponse({ status: 404, description: 'No such driver, or not visible to the logged-in user' })
@Controller('drivers/:driverId')
export class DriverDashboardController {
  constructor(
    private readonly tripsService: TripsService,
    private readonly incidentsService: IncidentsService,
  ) {}

  @ApiOperation({ summary: "The driver's trips matching the filters, newest first and paginated, each with its incidents" })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(filteredTripsPageSchema) })
  @Get('trips')
  async trips(
    @CurrentUser() viewer: UserDocument,
    @Param({ schema: driverParamSchema }) { driverId }: DriverParam,
    @Query({ schema: tripsFilterSchema }) dto: TripsFilterDto,
  ) {
    const id = await this.tripsService.resolveDashboardDriver(viewer, driverId);
    return this.tripsService.filterTrips(id, dto);
  }

  @ApiOperation({ summary: "The driver's totals over completed trips, and the last trip compared with the last 5" })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(tripTotalsSchema) })
  @Get('totals')
  async totals(@CurrentUser() viewer: UserDocument, @Param({ schema: driverParamSchema }) { driverId }: DriverParam) {
    const id = await this.tripsService.resolveDashboardDriver(viewer, driverId);
    return this.tripsService.getTotals(id);
  }

  @ApiOperation({ summary: "The driver's recent average, change since start, long-term average and best trip" })
  @Get('progress')
  async progress(@CurrentUser() viewer: UserDocument, @Param({ schema: driverParamSchema }) { driverId }: DriverParam) {
    const id = await this.tripsService.resolveDashboardDriver(viewer, driverId);
    return this.tripsService.progressComponentsData(id);
  }

  @ApiOperation({ summary: "The driver's score per completed trip, oldest first" })
  @Get('score-history')
  async scoreHistory(
    @CurrentUser() viewer: UserDocument,
    @Param({ schema: driverParamSchema }) { driverId }: DriverParam,
  ) {
    const id = await this.tripsService.resolveDashboardDriver(viewer, driverId);
    return this.tripsService.progressGraph(id);
  }

  @ApiOperation({ summary: "The driver's incidents (most points first) plus counts per type for the same filter" })
  @ApiResponse({ status: 200, standardSchema: BaseResponseSchema(incidentsOverviewSchema) })
  @Get('incidents')
  async incidents(
    @CurrentUser() viewer: UserDocument,
    @Param({ schema: driverParamSchema }) { driverId }: DriverParam,
    @Query({ schema: myIncidentsQuerySchema }) query: MyIncidentsQueryDto,
  ) {
    const id = await this.tripsService.resolveDashboardDriver(viewer, driverId);
    return this.incidentsService.getMyIncidents(id, query);
  }
}
