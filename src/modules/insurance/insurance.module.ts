import { AuthModule } from '@modules/auth/auth.module';
import { ConsentsModule } from '@modules/consents/consents.module';
import { OrganizationsModule } from '@modules/organizations/organizations.module';
import { Trip, TripSchema } from '@modules/trips/trips.model';
import { TripsModule } from '@modules/trips/trips.module';
import { UsersModule } from '@modules/users/users.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TransactionsModule } from '@shared/modules/transactions/transactions.module';
import { ApplicantsController } from './applicants/applicants.controller';
import { ApplicantsService } from './applicants/applicants.service';
import { AssessmentTripsRepository } from './assessments/assessment-trips.repository';
import { AssessmentsController } from './assessments/assessments.controller';
import { AssessmentsService } from './assessments/assessments.service';
import { ClaimsController } from './claims/claims.controller';
import { ClaimsService } from './claims/claims.service';
import { InsuranceRecordsService } from './insurance-records.service';
import { InsuranceApplicant, InsuranceApplicantSchema } from './models/applicant.model';
import { InsuranceAssessment, InsuranceAssessmentSchema } from './models/assessment.model';
import { InsuranceClaim, InsuranceClaimSchema } from './models/claim.model';
import { MyInsuranceController } from './my-insurance/my-insurance.controller';
import { MyInsuranceService } from './my-insurance/my-insurance.service';
import { InsuranceOverviewController } from './overview/overview.controller';
import { InsuranceOverviewService } from './overview/overview.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: InsuranceApplicant.name, schema: InsuranceApplicantSchema },
      { name: InsuranceAssessment.name, schema: InsuranceAssessmentSchema },
      { name: InsuranceClaim.name, schema: InsuranceClaimSchema },
      { name: Trip.name, schema: TripSchema },
    ]),
    AuthModule,
    ConsentsModule,
    OrganizationsModule,
    TransactionsModule,
    TripsModule,
    UsersModule,
  ],
  controllers: [
    ApplicantsController,
    AssessmentsController,
    ClaimsController,
    InsuranceOverviewController,
    MyInsuranceController,
  ],
  providers: [
    InsuranceRecordsService,
    ApplicantsService,
    AssessmentsService,
    AssessmentTripsRepository,
    ClaimsService,
    InsuranceOverviewService,
    MyInsuranceService,
  ],
})
export class InsuranceModule {}
