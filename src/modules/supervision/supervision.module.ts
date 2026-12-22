import { Module } from '@nestjs/common';
import { SupervisionService } from './supervision.service';
import { SupervisionController } from './supervision.controller';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { UsersModule } from '@modules/users/users.module';
import { SupervisionRepository } from './supervision.repository';
import { MongooseModule } from '@nestjs/mongoose';
import { Supervision, SupervisionSchema } from './supervision.model';
import { AccessModule } from '@modules/access';
import { OrganizationDriversController } from './organization-drivers.controller';
import { OrganizationInstructorsController } from './organization-instructors.controller';
import { DriversController } from './drivers.controller';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Supervision.name, schema: SupervisionSchema }]),
    UsersModule,
    OrganizationsModule,
    AccessModule,
  ],
  controllers: [SupervisionController, OrganizationDriversController, OrganizationInstructorsController, DriversController],
  providers: [SupervisionService, SupervisionRepository],
})
export class SupervisionModule {}
