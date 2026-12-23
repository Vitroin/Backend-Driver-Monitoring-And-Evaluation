import { AccessModule } from '@modules/access';
import { TripsModule } from '@modules/trips/trips.module';
import { UsersModule } from '@modules/users/users.module';
import { VehiclesModule } from '@modules/vehicles/vehicles.module';
import { Module } from '@nestjs/common';
import { FleetController } from './fleet.controller';
import { FleetService } from './fleet.service';

// Has no data of its own: it combines the other modules' services. None of them may import it back.
@Module({
  imports: [AccessModule, TripsModule, UsersModule, VehiclesModule],
  controllers: [FleetController],
  providers: [FleetService],
})
export class FleetModule {}
