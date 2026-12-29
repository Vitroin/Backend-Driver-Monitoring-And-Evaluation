import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { IncidentsModule } from './incidents/incidents.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { TripsModule } from './trips/trips.module';
import { UsersModule } from './users/users.module';
import { FastApiModule } from './fast-api/fast-api.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportsModule } from './reports/reports.module';
import { SupervisionModule } from './supervision/supervision.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { FleetModule } from './fleet/fleet.module';
import { ConsentsModule } from './consents/consents.module';
import { RidesModule } from './rides/rides.module';
import { PrivacyModule } from './privacy/privacy.module';
import { InsuranceModule } from './insurance/insurance.module';

const modules = [
  UsersModule,
  OrganizationsModule,
  AuthModule,
  TripsModule,
  IncidentsModule,
  FastApiModule,
  NotificationsModule,
  ReportsModule,
  SupervisionModule,
  VehiclesModule,
  FleetModule,
  ConsentsModule,
  InsuranceModule,
  RidesModule,
  PrivacyModule,
];

@Module({
  imports: modules,
  exports: modules,
})
export class FeaturesModule {}
