import { AuthModule } from '@modules/auth/auth.module';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TransactionsModule } from '@shared/modules/transactions/transactions.module';
import { InsuranceClient, InsuranceClientSchema } from './clients/client.model';
import { ClientsController } from './clients/clients.controller';
import { ClientsRepository } from './clients/clients.repository';
import { ClientsService } from './clients/clients.service';
import { MyInsuranceController } from './my-insurance/my-insurance.controller';
import { MyInsuranceService } from './my-insurance/my-insurance.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: InsuranceClient.name, schema: InsuranceClientSchema }]),
    AuthModule,
    OrganizationsModule,
    TransactionsModule,
  ],
  controllers: [ClientsController, MyInsuranceController],
  providers: [ClientsService, ClientsRepository, MyInsuranceService],
})
export class InsuranceModule {}
