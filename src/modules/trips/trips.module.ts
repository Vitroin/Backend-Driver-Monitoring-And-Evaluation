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
import { Organization, OrganizationSchema } from '@modules/organizations/organization.model';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Trip.name, schema: TripSchema },
      { name: TripRoutePoint.name, schema: TripRoutePointSchema },
      // Read only, for the pass threshold in evaluations
      { name: Organization.name, schema: OrganizationSchema },
    ]),
    IncidentsModule,
    AccessModule,
    TransactionsModule,
  ],
  controllers: [TripsController, TripMapController, EventReviewController, DriverDashboardController, ScopedListsController, EvaluationsController],
  providers: [TripsService, TripsRepository, TripMapService, TripRouteRepository, EvaluationsService],
  exports: [TripsService],
})
export class TripsModule {}