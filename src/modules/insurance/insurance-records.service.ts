import { ReviewStatus, UserStatus } from '@common/enums';
import { notFound } from '@common/errors';
import type { Viewer } from '@modules/access';
import { requireOrganization } from '@modules/organizations/require-organization';
import { riskForScore, roundToOneDecimal, average } from '@modules/trips/helpers';
import { Trip } from '@modules/trips/trips.model';
import { UsersService } from '@modules/users/users.service';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type QueryFilter, Types } from 'mongoose';
import {
  type AssessmentTrip,
  buildAssessmentReport,
  countedTrips,
  toTripSummary,
} from './assessments/assessment-trips';
import {
  type Activity,
  ApplicantActivityKind,
  type ApplicantDocument,
  ApplicantStage,
  InsuranceApplicant,
} from './models/applicant.model';
import {
  type AssessmentDocument,
  AssessmentKind,
  AssessmentStatus,
  InsuranceAssessment,
} from './models/assessment.model';
import { type ClaimDocument, ClaimStatus, InsuranceClaim } from './models/claim.model';

type NameOf = (id: Types.ObjectId) => { _id: string; name: string };

/** Until the insurer decides, an application follows its first assessment. */
const STAGE_OF: Record<AssessmentStatus, ApplicantStage> = {
  [AssessmentStatus.INVITED]: ApplicantStage.INVITED,
  [AssessmentStatus.RECORDING]: ApplicantStage.RECORDING,
  [AssessmentStatus.COMPLETED]: ApplicantStage.UNDER_REVIEW,
  [AssessmentStatus.REFUSED]: ApplicantStage.REFUSED,
  [AssessmentStatus.WITHDRAWN]: ApplicantStage.WITHDRAWN,
};

/**
 * Finds an insurer's records and describes them for the web app. Everything is limited to the caller's own company:
 * another insurer's records are a 404, like missing ones.
 */
@Injectable()
export class InsuranceRecordsService {
  constructor(
    @InjectModel(InsuranceApplicant.name) readonly applicants: Model<InsuranceApplicant>,
    @InjectModel(InsuranceAssessment.name) readonly assessments: Model<InsuranceAssessment>,
    @InjectModel(InsuranceClaim.name) readonly claims: Model<InsuranceClaim>,
    @InjectModel(Trip.name) private readonly tripModel: Model<Trip>,
    private readonly usersService: UsersService,
  ) {}

  /** Completes the assessments that have all their trips. Safe to call at any time; call it before reading. */
  async refresh(filter: QueryFilter<InsuranceAssessment>): Promise<void> {
    const running = await this.assessments.find({ ...filter, status: AssessmentStatus.RECORDING }).exec();
    const trips = await this.tripsOf(running);
    for (const { _id, applicant, requirements, kind } of running) {
      const counted = countedTrips(trips.get(_id.toString()) ?? [], requirements);
      if (counted.length < requirements.requiredTrips) continue;
      const completedAt = counted[requirements.requiredTrips - 1].stoppedAt ?? new Date();
      const done = await this.assessments
        .updateOne(
          { _id, status: AssessmentStatus.RECORDING },
          { $set: { status: AssessmentStatus.COMPLETED, completedAt } },
        )
        .exec();
      if (!done.modifiedCount) continue; // another request was faster
      await this.applicants
        .updateOne(
          { _id: applicant },
          {
            ...(kind === AssessmentKind.INITIAL && { $set: { stage: STAGE_OF[AssessmentStatus.COMPLETED] } }),
            $push: { activity: activity(ApplicantActivityKind.ASSESSMENT_COMPLETED, null, null, completedAt) },
          },
        )
        .exec();
    }
  }

  async applicant(employee: Viewer, _id: Types.ObjectId): Promise<ApplicantDocument> {
    const organization = requireOrganization(employee.organization);
    await this.refresh({ organization, applicant: _id });
    const applicant = await this.applicants.findOne({ _id, organization }).exec();
    if (!applicant) throw notFound('Applicant not found');
    return applicant;
  }

  async assessment(employee: Viewer, _id: Types.ObjectId): Promise<AssessmentDocument> {
    const organization = requireOrganization(employee.organization);
    await this.refresh({ _id, organization });
    const assessment = await this.assessments.findOne({ _id, organization }).exec();
    if (!assessment) throw notFound('Assessment not found');
    return assessment;
  }

  async claim(employee: Viewer, _id: Types.ObjectId): Promise<ClaimDocument> {
    const claim = await this.claims.findOne({ _id, organization: requireOrganization(employee.organization) }).exec();
    if (!claim) throw notFound('Claim not found');
    return claim;
  }

  /** Newest first. */
  assessmentsOf(applicant: Types.ObjectId): Promise<AssessmentDocument[]> {
    return this.assessments.find({ applicant }).sort({ createdAt: -1 }).exec();
  }

  claimsOf(applicant: Types.ObjectId): Promise<ClaimDocument[]> {
    return this.claims.find({ applicant }).sort({ reportedAt: -1 }).exec();
  }

  // ---------- the web app's shapes ----------

  async describeApplicants(applicants: ApplicantDocument[]) {
    const ids = applicants.map(({ _id }) => _id);
    const [accounts, assessments, openClaims, nameOf] = await Promise.all([
      this.usersService.findByIds(applicants.map(({ driver }) => driver)),
      this.assessments
        .find({ applicant: { $in: ids } })
        .sort({ createdAt: -1 })
        .exec(),
      this.claims
        .find({ applicant: { $in: ids }, status: ClaimStatus.OPEN }, { applicant: 1 })
        .lean()
        .exec(),
      this.names(applicants.flatMap(({ driver, decision }) => [driver, decision?.decidedBy])),
    ]);
    const latest = applicants.map(({ _id }) => assessments.find((assessment) => assessment.applicant.equals(_id)));
    const described = await this.describeAssessments(latest.flatMap((assessment) => assessment ?? []));
    return applicants.map((applicant) => {
      const { _id, driver, car, stage, createdAt, decision, quote, policy } = applicant;
      const account = accounts.find((user) => user._id.equals(driver));
      return {
        _id: _id.toString(),
        driver: nameOf(driver),
        email: account?.email ?? '',
        accountActive: !!account && account.status !== UserStatus.WAITING_FOR_ACTIVATION,
        car,
        stage,
        createdAt: createdAt.toISOString(),
        assessment: described.find((assessment) => assessment.applicantId === _id.toString()) ?? null,
        decision: decision && {
          outcome: decision.outcome,
          note: decision.note,
          decidedAt: decision.decidedAt.toISOString(),
          decidedBy: nameOf(decision.decidedBy),
          assessmentId: decision.assessment?.toString() ?? null,
        },
        quote: quote && {
          reference: quote.reference,
          premium: quote.premium,
          currency: quote.currency,
          validUntil: quote.validUntil,
          issuedAt: quote.issuedAt.toISOString(),
          assessmentId: quote.assessment?.toString() ?? null,
        },
        policy: toPolicy(policy),
        openClaims: openClaims.filter((claim) => claim.applicant.equals(_id)).length,
      };
    });
  }

  async describeApplicant(applicant: ApplicantDocument) {
    return (await this.describeApplicants([applicant]))[0];
  }

  async describeAssessments(assessments: AssessmentDocument[]) {
    const [trips, nameOf] = await Promise.all([
      this.tripsOf(assessments),
      this.names(assessments.map(({ driver }) => driver)),
    ]);
    return assessments.map((assessment) => {
      const counted = countedTrips(trips.get(assessment.id as string) ?? [], assessment.requirements);
      const isDone = assessment.status === AssessmentStatus.COMPLETED && counted.length > 0;
      const score = isDone ? roundToOneDecimal(average(counted.map((trip) => trip.score!))) : null;
      return {
        _id: assessment._id.toString(),
        applicantId: assessment.applicant.toString(),
        driver: nameOf(assessment.driver),
        kind: assessment.kind,
        status: assessment.status,
        requirements: {
          requiredTrips: assessment.requirements.requiredTrips,
          minTripKm: assessment.requirements.minTripKm,
        },
        countedTrips: counted.length,
        createdAt: assessment.createdAt.toISOString(),
        consentedAt: assessment.consentedAt?.toISOString() ?? null,
        completedAt: assessment.completedAt?.toISOString() ?? null,
        score,
        riskLevel: score === null ? null : riskForScore(score),
      };
    });
  }

  /** An assessment with its trips and, once it is completed, its report. */
  async describeDetail(assessment: AssessmentDocument) {
    const { requirements, status } = assessment;
    const [described, trips] = await Promise.all([this.describeAssessments([assessment]), this.tripsOf([assessment])]);
    const own = trips.get(assessment.id as string) ?? [];
    const counted = countedTrips(own, requirements);
    return {
      assessment: described[0],
      trips: own.map((trip, index) => toTripSummary(trip, index, requirements)),
      report: status === AssessmentStatus.COMPLETED && counted.length ? buildAssessmentReport(counted) : null,
    };
  }

  async describeClaims(claims: ClaimDocument[]) {
    const nameOf = await this.names(
      claims.flatMap(({ driver, reportedBy, closedBy }) => [driver, reportedBy, closedBy]),
    );
    return claims.map((claim) => ({
      _id: claim._id.toString(),
      reference: claim.reference,
      applicantId: claim.applicant.toString(),
      driver: nameOf(claim.driver),
      policyNumber: claim.policyNumber,
      occurredAt: claim.occurredAt.toISOString(),
      location: claim.location,
      severity: claim.severity,
      thirdParty: claim.thirdParty,
      description: claim.description,
      recorded: claim.trip !== null, // never which trip
      reportedAt: claim.reportedAt.toISOString(),
      reportedBy: nameOf(claim.reportedBy),
      reportedByDriver: claim.reportedBy.equals(claim.driver),
      status: claim.status,
      finding: claim.finding,
      closedAt: claim.closedAt?.toISOString() ?? null,
      closedBy: claim.closedBy && nameOf(claim.closedBy),
    }));
  }

  /** With the notes and the timeline: for claims staff only. */
  async describeClaimDetail(claim: ClaimDocument) {
    const [[described], nameOf] = await Promise.all([
      this.describeClaims([claim]),
      this.names([...claim.notes.map(({ author }) => author), ...claim.activity.map(({ by }) => by)]),
    ]);
    return {
      claim: described,
      notes: [...claim.notes]
        .reverse()
        .map(({ _id, author, at, text }) => ({
          _id: _id.toString(),
          author: nameOf(author),
          at: at.toISOString(),
          text,
        })),
      activity: toTimeline(claim.activity, nameOf),
    };
  }

  async describeActivity({ activity: lines }: ApplicantDocument) {
    return toTimeline(lines, await this.names(lines.map(({ by }) => by)));
  }

  private async names(ids: (Types.ObjectId | null | undefined)[]): Promise<NameOf> {
    const users = await this.usersService.findByIds(ids.filter((id): id is Types.ObjectId => !!id));
    const names = new Map(users.map((user) => [user.id as string, user.fullName]));
    return (id) => ({ _id: id.toString(), name: names.get(id.toString()) ?? '—' });
  }

  /** The trips of each assessment in the order they were started, by the assessment's id. */
  private async tripsOf(assessments: AssessmentDocument[]): Promise<Map<string, AssessmentTrip[]>> {
    const byAssessment = new Map<string, AssessmentTrip[]>();
    if (!assessments.length) return byAssessment;
    const trips = await this.tripModel
      .aggregate<AssessmentTrip>([
        { $match: { assessment: { $in: assessments.map(({ _id }) => _id) } } },
        { $sort: { startedAt: 1 } },
        {
          $lookup: {
            from: 'incidents',
            localField: '_id',
            foreignField: 'trip',
            pipeline: [
              { $match: { 'review.status': { $ne: ReviewStatus.FALSE_POSITIVE }, pointsDeducted: { $gt: 0 } } },
              { $project: { _id: 0, type: 1, points: '$pointsDeducted' } },
            ],
            as: 'incidents',
          },
        },
        {
          $project: {
            assessment: 1,
            status: 1,
            startedAt: 1,
            stoppedAt: 1,
            durationSeconds: 1,
            distanceKm: 1,
            averageSpeedKmh: 1,
            topSpeedKmh: 1,
            score: 1,
            incidents: 1,
          },
        },
      ])
      .exec();
    for (const trip of trips) {
      const id = trip.assessment!.toString();
      byAssessment.set(id, [...(byAssessment.get(id) ?? []), trip]);
    }
    return byAssessment;
  }
}

export const activity = <Kind extends string>(
  kind: Kind,
  by: Types.ObjectId | null,
  note: string | null = null,
  at = new Date(),
): Activity<Kind> => ({ at, kind, by, note });

export const toPolicy = (policy: InsuranceApplicant['policy']) =>
  policy && {
    number: policy.number,
    startsOn: policy.startsOn,
    renewsOn: policy.renewsOn,
    issuedAt: policy.issuedAt.toISOString(),
  };

/** Newest first. */
const toTimeline = (lines: Activity[], nameOf: NameOf) =>
  [...lines]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .map(({ at, kind, by, note }) => ({ at: at.toISOString(), kind, by: by && nameOf(by), note }));
