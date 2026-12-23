import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IncidentsModule } from '@modules/incidents/incidents.module';
import { TripMapController } from './trip-map/trip-map.controller';
import { TripMapService } from './trip-map/trip-map.service';
import { TripRoutePoint, TripRoutePointSchema } from './trip-map/trip-route-point.model';
import { TripRouteRepository } from './trip-map/trip-route.repository';
import { TripsController } from './trips.controller';
import { Trip, TripSchema } from './trips.model';
import { TripsRepository } from './trips.repository';
import { TripsService } from './trips.service';
import { AccessModule } from '@modules/access';
import { TransactionsModule } from '@shared/modules/transactions/transactions.module';
import { EventReviewController } from './event-review.controller';
import { DriverDashboardController } from './driver-dashboard.controller';
import { ScopedListsController } from './scoped-lists.controller';
import { EvaluationsController } from './evaluations/evaluations.controller';
import { EvaluationsService } from './evaluations/evaluations.service';
import { TripCounter, TripCounterSchema } from './planning/trip-counter.model';
import { TripCounterRepository } from './planning/trip-counter.repository';
import { TripPlanningController } from './planning/trip-planning.controller';
import { TripPlanningRepository } from './planning/trip-planning.repository';
import { TripPlanningService } from './planning/trip-planning.service';
import { TripStatsRepository } from './stats/trip-stats.repository';
import { TripStatsService } from './stats/trip-stats.service';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { UsersModule } from '@modules/users/users.module';
import { VehiclesModule } from '@modules/vehicles/vehicles.module';
import { Organization, OrganizationSchema } from '@modules/organizations/organization.model';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Trip.name, schema: TripSchema },
      { name: TripRoutePoint.name, schema: TripRoutePointSchema },
      { name: TripCounter.name, schema: TripCounterSchema },
      // Read only, for the pass threshold in evaluations
      { name: Organization.name, schema: OrganizationSchema },
    ]),
    IncidentsModule,
    AccessModule,
    TransactionsModule,
    OrganizationsModule,
    UsersModule,
    VehiclesModule,
  ],
  controllers: [TripsController, TripMapController, EventReviewController, DriverDashboardController, ScopedListsController, EvaluationsController, TripPlanningController],
  providers: [TripsService, TripsRepository, TripMapService, TripRouteRepository, EvaluationsService, TripPlanningService, TripPlanningRepository, TripCounterRepository, TripStatsService, TripStatsRepository],
  exports: [TripsService, TripStatsService],
})
export class TripsModule {}