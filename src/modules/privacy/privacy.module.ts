import { ConsentsModule } from '@modules/consents/consents.module';
import { RidesModule } from '@modules/rides/rides.module';
import { TripsModule } from '@modules/trips/trips.module';
import { UsersModule } from '@modules/users/users.module';
import { Module } from '@nestjs/common';
import { PrivacyController } from './privacy.controller';

@Module({
  imports: [ConsentsModule, RidesModule, TripsModule, UsersModule],
  controllers: [PrivacyController],
})
export class PrivacyModule {}
