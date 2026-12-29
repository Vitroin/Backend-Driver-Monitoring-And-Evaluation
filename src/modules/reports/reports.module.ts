import { FastApiModule } from '@modules/fast-api/fast-api.module';
import { IncidentsModule } from '@modules/incidents/incidents.module';
import { TripsModule } from '@modules/trips/trips.module';
import { UsersModule } from '@modules/users/users.module';
import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { TripReportController } from './trip-report.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [IncidentsModule, TripsModule, FastApiModule, UsersModule],
  controllers: [ReportsController, TripReportController],
  providers: [ReportsService],
})
export class ReportsModule {}
