import { Module } from '@nestjs/common';
import { SupervisionService } from './supervision.service';
import { SupervisionController } from './controllers/supervision.controller';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { AuthModule } from '@modules/auth/auth.module';
import { UsersModule } from '@modules/users/users.module';
import { SupervisionRepository } from './supervision.repository';
import { MongooseModule } from '@nestjs/mongoose';
import { Supervision, SupervisionSchema } from './supervision.model';
import { AccessModule } from '@modules/access';
import { OrganizationDriversController } from './controllers/organization-drivers.controller';
import { OrganizationInstructorsController } from './controllers/organization-instructors.controller';
import { OrganizationManagersController } from './controllers/organization-managers.controller';
import { VehiclesModule } from '@modules/vehicles/vehicles.module';
import { TripsModule } from '@modules/trips/trips.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Supervision.name, schema: SupervisionSchema }]),
    UsersModule,
    OrganizationsModule,
    AccessModule,
    TripsModule,
    VehiclesModule,
    AuthModule,
  ],
  controllers: [
    SupervisionController,
    OrganizationDriversController,
    OrganizationInstructorsController,
    OrganizationManagersController,
  ],
  providers: [SupervisionService, SupervisionRepository],
})
export class SupervisionModule {}
