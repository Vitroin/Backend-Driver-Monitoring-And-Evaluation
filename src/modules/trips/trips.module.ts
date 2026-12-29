import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AccessModule } from '@modules/access';
import { FastApiModule } from '@modules/fast-api/fast-api.module';
import { Incident, IncidentSchema } from '@modules/incidents/incidents.model';
import { IncidentsModule } from '@modules/incidents/incidents.module';
import { Organization, OrganizationSchema } from '@modules/organizations/organization.model';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { UsersModule } from '@modules/users/users.module';
import { VehiclesModule } from '@modules/vehicles/vehicles.module';
import { TransactionsModule } from '@shared/modules/transactions/transactions.module';

import { TripsController } from './trips.controller';
import { Trip, TripSchema } from './trips.model';
import { TripsRepository } from './trips.repository';
import { TripsService } from './trips.service';
import { DriverDashboardController } from './driver-dashboard.controller';
import { EventReviewController } from './event-review.controller';
import { ScopedListsController } from './scoped-lists.controller';

import { TelemetryBatch, TelemetryBatchSchema } from './ingestion/telemetry-batch.model';
import { TelemetryBatchRepository } from './ingestion/telemetry-batch.repository';
import { TelemetryGateway } from './ingestion/telemetry.gateway';
import { TelemetryService } from './ingestion/telemetry.service';
import { EvaluationsController } from './evaluations/evaluations.controller';
import { EvaluationsService } from './evaluations/evaluations.service';
import { SystemHealthController } from './health/system-health.controller';
import { SystemHealthService } from './health/system-health.service';
import { TripCounter, TripCounterSchema } from './planning/trip-counter.model';
import { TripCounterRepository } from './planning/trip-counter.repository';
import { TripPlanningController } from './planning/trip-planning.controller';
import { TripPlanningRepository } from './planning/trip-planning.repository';
import { TripPlanningService } from './planning/trip-planning.service';
import { TRIP_PROCESSING_QUEUE } from './processing/trip-processing.constant';
import { TripProcessingProcessor } from './processing/trip-processing.processor';
import { TripProcessingQueue } from './processing/trip-processing.queue';
import { TripProcessingService } from './processing/trip-processing.service';
import { TripRecordingController } from './recording/trip-recording.controller';
import { TripRecordingRepository } from './recording/trip-recording.repository';
import { TripRecordingService } from './recording/trip-recording.service';
import { ScoringConfigController } from './scoring/scoring-config.controller';
import { TripStatsRepository } from './stats/trip-stats.repository';
import { TripStatsService } from './stats/trip-stats.service';
import { TripMapController } from './trip-map/trip-map.controller';
import { TripMapService } from './trip-map/trip-map.service';
import { TripRoutePoint, TripRoutePointSchema } from './trip-map/trip-route-point.model';
import { TripRouteRepository } from './trip-map/trip-route.repository';
import { TripsWebController } from './web/trips-web.controller';
import { TripsWebRepository } from './web/trips-web.repository';
import { TripsWebService } from './web/trips-web.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Trip.name, schema: TripSchema },
      { name: TripRoutePoint.name, schema: TripRoutePointSchema },
      { name: TripCounter.name, schema: TripCounterSchema },
      { name: TelemetryBatch.name, schema: TelemetryBatchSchema },
      // Read only, for the lists of the web app
      { name: Incident.name, schema: IncidentSchema },
      // Read only, for the pass threshold in evaluations
      { name: Organization.name, schema: OrganizationSchema },
    ]),
    BullModule.registerQueue({ name: TRIP_PROCESSING_QUEUE }),
    IncidentsModule,
    FastApiModule,
    AccessModule,
    TransactionsModule,
    OrganizationsModule,
    UsersModule,
    VehiclesModule,
  ],
  controllers: [
    TripsController,
    TripMapController,
    EventReviewController,
    DriverDashboardController,
    ScopedListsController,
    EvaluationsController,
    TripPlanningController,
    TripRecordingController,
    ScoringConfigController,
    SystemHealthController,
    TripsWebController,
  ],
  providers: [
    TripsService,
    TripsRepository,
    TripMapService,
    TripRouteRepository,
    EvaluationsService,
    TripPlanningService,
    TripPlanningRepository,
    TripCounterRepository,
    TripStatsService,
    TripStatsRepository,
    TripRecordingService,
    TripRecordingRepository,
    TelemetryGateway,
    TelemetryService,
    TelemetryBatchRepository,
    TripProcessingQueue,
    TripProcessingProcessor,
    TripProcessingService,
    SystemHealthService,
    TripsWebService,
    TripsWebRepository,
  ],
  exports: [TripsService, TripsWebService, TripStatsService, TripRecordingService, TripMapService],
})
export class TripsModule {}
