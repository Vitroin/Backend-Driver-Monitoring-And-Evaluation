import { AccessModule } from '@modules/access';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { TripsModule } from '@modules/trips/trips.module';
import { VehiclesModule } from '@modules/vehicles/vehicles.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TransactionsModule } from '@shared/modules/transactions/transactions.module';
import { Defect, DefectSchema } from './defect.model';
import { DefectsController } from './defects.controller';
import { DefectsRepository } from './defects.repository';
import { DefectsService } from './defects.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Defect.name, schema: DefectSchema }]),
    AccessModule,
    OrganizationsModule,
    TripsModule,
    VehiclesModule,
    TransactionsModule,
  ],
  controllers: [DefectsController],
  providers: [DefectsService, DefectsRepository],
})
export class DefectsModule {}
