import { conflict, invalid, notFound } from '@common/errors';
import { egyptDay } from '@common/types';
import type { Viewer } from '@modules/access';
import { requireOrganization } from '@modules/organizations/require-organization';
import { TripDetailsService } from '@modules/trips/web/trip-details.service';
import { TripsWebService } from '@modules/trips/web/trips-web.service';
import { Injectable } from '@nestjs/common';
import { mongo, Types, type UpdateQuery } from 'mongoose';
import { AssessmentTripsRepository } from '../assessments/assessment-trips.repository';
import type {
  AccidentDto,
  ClaimNoteDto,
  ClaimsQueryDto,
  OutcomeDto,
  RegisterClaimDto,
  ReopenDto,
} from '../insurance.dto';
import { activity, InsuranceRecordsService } from '../insurance-records.service';
import { ApplicantActivityKind, type ApplicantDocument } from '../models/applicant.model';
import { ClaimActivityKind, type ClaimDocument, ClaimStatus, type InsuranceClaim } from '../models/claim.model';

const MAX_TRIES = 5;

/** Accidents and their investigation. Claims staff decide who was at fault; Sahi's detections are evidence only. */
@Injectable()
export class ClaimsService {
  constructor(
    private readonly records: InsuranceRecordsService,
    private readonly tripsRepository: AssessmentTripsRepository,
    private readonly tripDetailsService: TripDetailsService,
    private readonly tripsWebService: TripsWebService,
  ) {}

  async list(employee: Viewer, { status }: ClaimsQueryDto) {
    const filter = { organization: requireOrganization(employee.organization), ...(status && { status }) };
    return this.records.describeClaims(await this.records.claims.find(filter).sort({ reportedAt: -1 }).exec());
  }

  async get(employee: Viewer, id: Types.ObjectId) {
    return this.records.describeClaimDetail(await this.records.claim(employee, id));
  }

  /** For a client who reported the accident by phone. */
  async register(employee: Viewer, { applicantId, ...accident }: RegisterClaimDto) {
    const applicant = await this.records.applicant(employee, new Types.ObjectId(applicantId));
    return this.open(applicant, accident, employee);
  }

  /** The accident must be on an insured day. The trip recorded at that moment, if any, becomes the evidence. */
  async open(applicant: ApplicantDocument, accident: AccidentDto, reporter: Viewer) {
    const { _id, organization, driver, policy } = applicant;
    const day = egyptDay(accident.occurredAt);
    if (!policy || day < policy.startsOn || day > policy.renewsOn) {
      throw invalid('insurance.errors.notCovered', 'The accident is outside the policy’s dates');
    }
    const now = new Date();
    const claim = await this.createWithReference(organization, {
      ...accident,
      organization,
      applicant: _id,
      driver,
      policyNumber: policy.number,
      trip: await this.tripsRepository.findAt(driver, accident.occurredAt),
      reportedAt: now,
      reportedBy: reporter._id,
      activity: [activity(ClaimActivityKind.REPORTED, reporter._id, null, now)],
    });
    const line = activity(ApplicantActivityKind.ACCIDENT_REPORTED, reporter._id, claim.reference, now);
    await this.records.applicants.updateOne({ _id }, { $push: { activity: line } }).exec();
    return (await this.records.describeClaims([claim]))[0];
  }

  async addNote(employee: Viewer, id: Types.ObjectId, { note }: ClaimNoteDto) {
    return this.change(employee, id, ClaimStatus.OPEN, {
      $push: { notes: { _id: new Types.ObjectId(), author: employee._id, at: new Date(), text: note } },
    });
  }

  async close(employee: Viewer, id: Types.ObjectId, { finding, note }: OutcomeDto) {
    return this.change(employee, id, ClaimStatus.OPEN, {
      $set: { status: ClaimStatus.CLOSED, finding, closedAt: new Date(), closedBy: employee._id },
      $push: { activity: activity(ClaimActivityKind.CLOSED, employee._id, note) },
    });
  }

  async reopen(employee: Viewer, id: Types.ObjectId, { note }: ReopenDto) {
    return this.change(employee, id, ClaimStatus.CLOSED, {
      $set: { status: ClaimStatus.OPEN, finding: null, closedAt: null, closedBy: null },
      $push: { activity: activity(ClaimActivityKind.REOPENED, employee._id, note) },
    });
  }

  /** The one trip recorded at the time. Looking at it is written to the timeline, once per person and day. */
  async evidence(employee: Viewer, id: Types.ObjectId) {
    const claim = await this.records.claim(employee, id);
    const trip = requireTrip(claim);
    const today = egyptDay(new Date());
    const seenToday = claim.activity.some(
      ({ kind, by, at }) =>
        kind === ClaimActivityKind.EVIDENCE_VIEWED && by?.equals(employee._id) && egyptDay(at) === today,
    );
    if (!seenToday) {
      const line = activity(ClaimActivityKind.EVIDENCE_VIEWED, employee._id);
      await this.records.claims.updateOne({ _id: id }, { $push: { activity: line } }).exec();
    }
    const [described, events, route] = await Promise.all([
      this.tripsWebService.describeOne(claim.organization, trip),
      this.tripDetailsService.eventsOf(employee, trip),
      this.tripDetailsService.routeOf(trip),
    ]);
    return { trip: described, events, route };
  }

  async evidenceSignals(employee: Viewer, id: Types.ObjectId) {
    return this.tripDetailsService.signalsOf(requireTrip(await this.records.claim(employee, id)));
  }

  /** CL-2026-0001, 0002, … Another claim may take the number first, so it tries again. */
  private async createWithReference(
    organization: Types.ObjectId,
    fields: Partial<InsuranceClaim>,
  ): Promise<ClaimDocument> {
    for (let attempt = 1; ; attempt++) {
      const number = (await this.records.claims.countDocuments({ organization }).exec()) + attempt;
      const reference = `CL-${new Date().getFullYear()}-${String(number).padStart(4, '0')}`;
      try {
        return await new this.records.claims({ ...fields, reference }).save();
      } catch (error) {
        if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
        if (error.keyPattern?.occurredAt) {
          throw conflict('insurance.errors.alreadyReported', 'This accident is already reported');
        }
        if (attempt === MAX_TRIES) throw error;
      }
    }
  }

  private async change(employee: Viewer, id: Types.ObjectId, from: ClaimStatus, update: UpdateQuery<InsuranceClaim>) {
    await this.records.claim(employee, id); // 404 for another insurer's claim
    const claim = await this.records.claims
      .findOneAndUpdate({ _id: id, status: from }, update, { returnDocument: 'after' })
      .exec();
    if (!claim) {
      throw from === ClaimStatus.OPEN
        ? conflict('insurance.errors.claimClosed', 'This claim is closed')
        : conflict('insurance.errors.claimOpen', 'This claim is open');
    }
    return this.records.describeClaimDetail(claim);
  }
}

function requireTrip({ trip }: ClaimDocument): Types.ObjectId {
  if (!trip) throw notFound('No trip was recorded at that time', 'insurance.errors.noRecording');
  return trip;
}
