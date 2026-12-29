import { IncidentsModule } from '@modules/incidents/incidents.module';
import { Trip, TripSchema } from '@modules/trips/trips.model';
import { TripsModule } from '@modules/trips/trips.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RidesController } from './rides.controller';
import { RidesRepository } from './rides.repository';
import { RidesService } from './rides.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: Trip.name, schema: TripSchema }]), TripsModule, IncidentsModule],
  controllers: [RidesController],
  providers: [RidesService, RidesRepository],
  exports: [RidesService],
})
export class RidesModule {}
