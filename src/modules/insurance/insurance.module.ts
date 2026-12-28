import { AuthModule } from '@modules/auth/auth.module';
import { IncidentsModule } from '@modules/incidents/incidents.module';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { TripsModule } from '@modules/trips/trips.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TransactionsModule } from '@shared/modules/transactions/transactions.module';
import { Claim, ClaimSchema } from './claims/claim.model';
import { ClaimsController } from './claims/claims.controller';
import { ClaimsRepository } from './claims/claims.repository';
import { ClaimsService } from './claims/claims.service';
import { MyClaimsController } from './claims/my-claims.controller';
import { MyClaimsService } from './claims/my-claims.service';
import { ClientReportController } from './client-report/client-report.controller';
import { ClientReportService } from './client-report/client-report.service';
import { ClientTripsController } from './client-trips/client-trips.controller';
import { ClientTripsService } from './client-trips/client-trips.service';
import { InsuranceClient, InsuranceClientSchema } from './clients/client.model';
import { ClientsController } from './clients/clients.controller';
import { ClientsRepository } from './clients/clients.repository';
import { ClientsService } from './clients/clients.service';
import { MyInsuranceController } from './my-insurance/my-insurance.controller';
import { MyInsuranceService } from './my-insurance/my-insurance.service';
import { OverviewController } from './overview/overview.controller';
import { OverviewService } from './overview/overview.service';
import { ProgressService } from './progress/progress.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: InsuranceClient.name, schema: InsuranceClientSchema },
      { name: Claim.name, schema: ClaimSchema },
    ]),
    AuthModule,
    IncidentsModule,
    OrganizationsModule,
    TransactionsModule,
    TripsModule,
  ],
  controllers: [
    ClientsController,
    ClientTripsController,
    ClientReportController,
    MyInsuranceController,
    ClaimsController,
    MyClaimsController,
    OverviewController,
  ],
  providers: [
    ClientsService,
    ClientsRepository,
    ClientTripsService,
    ClientReportService,
    MyInsuranceService,
    ProgressService,
    ClaimsService,
    ClaimsRepository,
    MyClaimsService,
    OverviewService,
  ],
})
export class InsuranceModule {}
