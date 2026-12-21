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
import { SupervisionModule } from '@modules/supervision/supervision.module';
import { TransactionsModule } from '@shared/modules/transactions/transactions.module';
import { EventReviewController } from './event-review.controller';
import { DriverDashboardController } from './driver-dashboard.controller';
import { ScopedListsController } from './scoped-lists.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Trip.name, schema: TripSchema },
      { name: TripRoutePoint.name, schema: TripRoutePointSchema },
    ]),
    IncidentsModule,
    SupervisionModule,
    TransactionsModule,
  ],
  controllers: [TripsController, TripMapController, EventReviewController, DriverDashboardController, ScopedListsController],
  providers: [TripsService, TripsRepository, TripMapService, TripRouteRepository],
  exports: [TripsService],
})
export class TripsModule {}