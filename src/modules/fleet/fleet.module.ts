import { AccessModule } from '@modules/access';
import { Defect, DefectSchema } from '@modules/defects/defect.model';
import { IncidentsModule } from '@modules/incidents/incidents.module';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { Trip, TripSchema } from '@modules/trips/trips.model';
import { TripsModule } from '@modules/trips/trips.module';
import { UsersModule } from '@modules/users/users.module';
import { VehiclesModule } from '@modules/vehicles/vehicles.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TransactionsModule } from '@shared/modules/transactions/transactions.module';
import { AnalyticsRepository } from './analytics/analytics.repository';
import { AnalyticsService } from './analytics/analytics.service';
import { FleetException, FleetExceptionSchema } from './exceptions/exception.model';
import { ExceptionsService } from './exceptions/exceptions.service';
import { FleetController, FleetReportsController } from './fleet.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: FleetException.name, schema: FleetExceptionSchema },
      { name: Defect.name, schema: DefectSchema },
      { name: Trip.name, schema: TripSchema }, // read only
    ]),
    AccessModule,
    IncidentsModule,
    OrganizationsModule,
    TransactionsModule,
    TripsModule,
    UsersModule,
    VehiclesModule,
  ],
  controllers: [FleetController, FleetReportsController],
  providers: [AnalyticsService, AnalyticsRepository, ExceptionsService],
})
export class FleetModule {}
