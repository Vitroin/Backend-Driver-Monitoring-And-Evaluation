import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Vehicle, VehicleSchema } from './vehicle.model';
import { VehiclesController } from './vehicles.controller';
import { VehiclesRepository } from './vehicles.repository';
import { Defect, DefectSchema } from '@modules/defects/defect.model';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { VehiclesService } from './vehicles.service';
import { VehiclesWebService } from './vehicles-web.service';

// Never imports TripsModule: trips will import this one to check a trip's vehicle.
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Vehicle.name, schema: VehicleSchema },
      { name: Defect.name, schema: DefectSchema },
    ]),
    OrganizationsModule,
  ],
  controllers: [VehiclesController],
  providers: [VehiclesService, VehiclesWebService, VehiclesRepository],
  exports: [VehiclesService],
})
export class VehiclesModule {}
