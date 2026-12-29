import { conflict, notFound } from '@common/errors';
import type { Viewer } from '@modules/access';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { TripRecordingService } from '@modules/trips/recording/trip-recording.service';
import { Injectable } from '@nestjs/common';
import { AssessmentTripsRepository } from '../assessments/assessment-trips.repository';
import { ClaimsService } from '../claims/claims.service';
import type { AccidentDto } from '../insurance.dto';
import { activity, InsuranceRecordsService, toPolicy } from '../insurance-records.service';
import { ApplicantActivityKind, type ApplicantDocument, ApplicantStage } from '../models/applicant.model';
import { AssessmentKind, AssessmentStatus } from '../models/assessment.model';

/** The client's side: read what the insurer asks for, accept or refuse, drive the trips, report an accident. */
@Injectable()
export class MyInsuranceService {
  constructor(
    private readonly records: InsuranceRecordsService,
    private readonly claimsService: ClaimsService,
    private readonly tripsRepository: AssessmentTripsRepository,
    private readonly tripRecordingService: TripRecordingService,
    private readonly organizationsService: OrganizationsService,
  ) {}

  async get(driver: Viewer) {
    const { _id, organization, stage, policy } = await this.findMine(driver);
    const [insurer, [latest], claims] = await Promise.all([
      this.organizationsService.getById(organization.toString()),
      this.records.assessmentsOf(_id),
      this.records.claimsOf(_id).then((found) => this.records.describeClaims(found)),
    ]);
    const detail = latest ? await this.records.describeDetail(latest) : null;
    return {
      insurerName: insurer.name,
      stage,
      assessment: detail?.assessment ?? null,
      trips: detail?.trips ?? [],
      policy: toPolicy(policy),
      claims,
    };
  }

  /** Nothing is recorded for the insurer before the client accepts. A refusal is final. */
  async answer(driver: Viewer, accepts: boolean) {
    const applicant = await this.findMine(driver);
    const status = accepts ? AssessmentStatus.RECORDING : AssessmentStatus.REFUSED;
    const assessment = await this.records.assessments
      .findOneAndUpdate(
        { applicant: applicant._id, status: AssessmentStatus.INVITED },
        { $set: { status, consentedAt: accepts ? new Date() : null } },
      )
      .exec();
    if (!assessment) throw conflict('insurance.errors.stage', 'Nothing is waiting for your answer');
    const kind = accepts ? ApplicantActivityKind.CONSENTED : ApplicantActivityKind.REFUSED;
    // Refusing a renewal doesn't end the policy
    const follows = assessment.kind === AssessmentKind.INITIAL;
    await this.records.applicants
      .updateOne(
        { _id: applicant._id },
        {
          ...(follows && { $set: { stage: accepts ? ApplicantStage.RECORDING : ApplicantStage.REFUSED } }),
          $push: { activity: activity(kind, driver._id) },
        },
      )
      .exec();
    return this.get(driver);
  }

  /** Starts a trip the insurer will see; the client's phone records it. One at a time, and it can't be taken back. */
  async startTrip(driver: Viewer) {
    const applicant = await this.findMine(driver);
    const [assessment] = await this.records.assessmentsOf(applicant._id);
    if (assessment?.status !== AssessmentStatus.RECORDING) {
      throw conflict('insurance.errors.stage', 'Your insurer is not asking for trips');
    }
    if (await this.tripsRepository.hasUnfinished(assessment._id)) {
      throw conflict('insurance.errors.tripRunning', 'Your last trip is not finished yet');
    }
    const { settings } = await this.organizationsService.getById(applicant.organization.toString());
    await this.tripRecordingService.start({
      driver: driver._id,
      organization: applicant.organization,
      vehicle: applicant.car,
      speedLimitKmh: settings.speedLimitKmh,
      assessment: assessment._id,
    });
    return this.get(driver);
  }

  async reportAccident(driver: Viewer, accident: AccidentDto) {
    return this.claimsService.open(await this.findMine(driver), accident, driver);
  }

  private async findMine(driver: Viewer): Promise<ApplicantDocument> {
    await this.records.refresh({ driver: driver._id });
    const applicant = await this.records.applicants.findOne({ driver: driver._id }).exec();
    if (!applicant) throw notFound('You have no insurance application', 'insurance.errors.noApplication');
    return applicant;
  }
}
