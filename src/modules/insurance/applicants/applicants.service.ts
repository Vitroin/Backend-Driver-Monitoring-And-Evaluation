import { UserRole, UserStatus } from '@common/enums';
import { conflict, invalid } from '@common/errors';
import { egyptDay } from '@common/types';
import type { Viewer } from '@modules/access';
import { AuthService } from '@modules/auth/auth.service';
import { DEFAULT_ASSESSMENT_REQUIREMENTS } from '@modules/organizations/fleet-policy';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { UsersService } from '@modules/users/users.service';
import { Injectable } from '@nestjs/common';
import { TransactionService } from '@shared/modules/transactions/transactions.service';
import { mongo, Types, type UpdateQuery } from 'mongoose';
import { AssessmentTripsRepository } from '../assessments/assessment-trips.repository';
import type { ApplicantsQueryDto, DecisionDto, NewApplicantDto, PolicyDto, WithdrawDto } from '../insurance.dto';
import { activity, InsuranceRecordsService } from '../insurance-records.service';
import {
  ApplicantActivityKind,
  type ApplicantDocument,
  ApplicantStage,
  type InsuranceApplicant,
} from '../models/applicant.model';
import { AssessmentKind, AssessmentStatus } from '../models/assessment.model';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_POLICY_DAYS = 731;
const RUNNING = [AssessmentStatus.INVITED, AssessmentStatus.RECORDING];
const { INVITED, RECORDING, UNDER_REVIEW, QUOTED, INSURED, DECLINED, WITHDRAWN } = ApplicantStage;

/** The insurer's applications: invite, follow, decide, issue a policy, renew. */
@Injectable()
export class ApplicantsService {
  constructor(
    private readonly records: InsuranceRecordsService,
    private readonly tripsRepository: AssessmentTripsRepository,
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly organizationsService: OrganizationsService,
    private readonly transactions: TransactionService,
  ) {}

  async list(employee: Viewer, { stage }: ApplicantsQueryDto) {
    const organization = requireOrganization(employee.organization);
    await this.records.refresh({ organization });
    const applicants = await this.records.applicants
      .find({ organization, ...(stage && { stage }) })
      .sort({ createdAt: -1 })
      .exec();
    return this.records.describeApplicants(applicants);
  }

  async get(employee: Viewer, id: Types.ObjectId) {
    const applicant = await this.records.applicant(employee, id);
    const [described, assessments, timeline, claims] = await Promise.all([
      this.records.describeApplicant(applicant),
      this.records.assessmentsOf(id).then((found) => this.records.describeAssessments(found)),
      this.records.describeActivity(applicant),
      this.records.claimsOf(id).then((found) => this.records.describeClaims(found)),
    ]);
    return { applicant: described, assessments, activity: timeline, claims };
  }

  /** Creates the client's account, emails them the setup link and asks for the trips. All or nothing. */
  async create(employee: Viewer, { name, email, car }: NewApplicantDto) {
    const organization = requireOrganization(employee.organization);
    const applicant = await this.transactions.run(async () => {
      const driver = await this.authService.inviteUser({
        fullName: name,
        email,
        role: UserRole.DRIVER,
        organization: organization.toString(),
      });
      const created = await new this.records.applicants({
        organization,
        driver: driver._id,
        car,
        activity: [activity(ApplicantActivityKind.CREATED, employee._id)],
      }).save();
      await this.requestAssessment(created, AssessmentKind.INITIAL);
      return created;
    });
    return this.records.describeApplicant(applicant);
  }

  async resendInvitation(employee: Viewer, id: Types.ObjectId): Promise<void> {
    const { driver, stage } = await this.records.applicant(employee, id);
    const account = await this.usersService.findById(driver.toString());
    if (stage !== INVITED || account?.status !== UserStatus.WAITING_FOR_ACTIVATION) {
      throw conflict('insurance.errors.notInvited', 'This client has already set up their account');
    }
    await this.authService.resendInvitation(account);
    await this.log(id, ApplicantActivityKind.INVITATION_RESENT, employee);
  }

  /** Stops the application. An unused invitation stops working, and a running trip no longer reaches the insurer. */
  async withdraw(employee: Viewer, id: Types.ObjectId, { note }: WithdrawDto) {
    const { driver } = await this.records.applicant(employee, id);
    return this.transactions.run(async () => {
      const applicant = await this.change(id, [INVITED, RECORDING, UNDER_REVIEW, QUOTED], {
        $set: { stage: WITHDRAWN },
        $push: { activity: activity(ApplicantActivityKind.WITHDRAWN, employee._id, note || null) },
      });
      const running = { applicant: id, status: { $in: RUNNING } };
      const ids = (await this.records.assessments.find(running).exec()).map((assessment) => assessment._id);
      await this.records.assessments.updateMany(running, { $set: { status: AssessmentStatus.WITHDRAWN } }).exec();
      await this.tripsRepository.detachUnfinished(ids);
      const account = await this.usersService.findById(driver.toString());
      if (account?.status === UserStatus.WAITING_FOR_ACTIVATION) {
        await this.authService.deactivateUser(driver.toString(), employee._id.toString());
      }
      return this.records.describeApplicant(applicant);
    });
  }

  /** Records the insurer's own quote or refusal. */
  async decide(employee: Viewer, id: Types.ObjectId, { outcome, note, quote }: DecisionDto) {
    const { stage } = await this.records.applicant(employee, id);
    const [latest] = await this.records.assessmentsOf(id);
    const isRenewed = latest?.kind === AssessmentKind.RENEWAL && latest.status === AssessmentStatus.COMPLETED;
    if (stage === INSURED && !isRenewed) throw wrongStage(stage);
    if (outcome === 'DECLINE' && note.length < 5) throw invalid('insurance.errors.reason', 'A refusal needs a reason');
    if (outcome === 'QUOTE' && !quote) throw invalid('insurance.errors.premium', 'A quote needs a price');
    if (quote && quote.validUntil < egyptDay(new Date())) {
      throw invalid('insurance.errors.validUntil', 'The quote must be valid today or later');
    }
    const now = new Date();
    const assessment = latest?.status === AssessmentStatus.COMPLETED ? latest._id : null;
    const isQuote = outcome === 'QUOTE';
    const applicant = await this.change(id, [UNDER_REVIEW, QUOTED, ...(isRenewed ? [INSURED] : [])], {
      $set: {
        stage: isQuote ? QUOTED : DECLINED,
        quote: isQuote ? { ...quote!, issuedAt: now, assessment } : null,
        decision: { outcome, note: note || null, decidedAt: now, decidedBy: employee._id, assessment },
      },
      $push: {
        activity: activity(
          isQuote ? ApplicantActivityKind.QUOTED : ApplicantActivityKind.DECLINED,
          employee._id,
          note || null,
        ),
      },
    });
    return this.records.describeApplicant(applicant);
  }

  async issuePolicy(employee: Viewer, id: Types.ObjectId, { number, startsOn, renewsOn }: PolicyDto) {
    const { quote, stage } = await this.records.applicant(employee, id);
    if (stage !== QUOTED) throw wrongStage(stage);
    if (!quote || quote.validUntil < egyptDay(new Date())) {
      throw conflict('insurance.errors.quoteExpired', 'The quote is no longer valid');
    }
    const days = (Date.parse(renewsOn) - Date.parse(startsOn)) / DAY_MS;
    if (days <= 0 || days > MAX_POLICY_DAYS) {
      throw invalid('insurance.errors.policyDates', 'A policy renews after it starts, within two years');
    }
    try {
      const applicant = await this.change(id, [QUOTED], {
        $set: { stage: INSURED, policy: { number, startsOn, renewsOn, issuedAt: new Date() } },
        $push: { activity: activity(ApplicantActivityKind.POLICY_ISSUED, employee._id, number) },
      });
      return this.records.describeApplicant(applicant);
    } catch (error) {
      if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
      throw conflict('insurance.errors.policyTaken', 'Another client has this policy number');
    }
  }

  /** Asks an insured client for new trips. They accept or refuse, like the first time. */
  async renew(employee: Viewer, id: Types.ObjectId) {
    const { stage } = await this.records.applicant(employee, id);
    if (stage !== INSURED) throw wrongStage(stage);
    if (await this.records.assessments.exists({ applicant: id, status: { $in: RUNNING } })) {
      throw conflict('insurance.errors.assessmentRunning', 'This client is already driving for you');
    }
    return this.transactions.run(async () => {
      const applicant = await this.change(id, [INSURED], {
        $push: { activity: activity(ApplicantActivityKind.RENEWAL_STARTED, employee._id) },
      });
      await this.requestAssessment(applicant, AssessmentKind.RENEWAL);
      return this.records.describeApplicant(applicant);
    });
  }

  private async requestAssessment({ _id, organization, driver }: ApplicantDocument, kind: AssessmentKind) {
    const { settings } = await this.organizationsService.getById(organization.toString());
    const { requiredTrips, minTripKm } = settings.assessment ?? DEFAULT_ASSESSMENT_REQUIREMENTS;
    const requirements = { requiredTrips, minTripKm };
    await new this.records.assessments({ organization, applicant: _id, driver, kind, requirements }).save();
  }

  private async log(_id: Types.ObjectId, kind: ApplicantActivityKind, by: Viewer) {
    await this.records.applicants.updateOne({ _id }, { $push: { activity: activity(kind, by._id) } }).exec();
  }

  /** Only while the application has one of these stages, so two employees can't decide at the same moment. */
  private async change(_id: Types.ObjectId, from: ApplicantStage[], update: UpdateQuery<InsuranceApplicant>) {
    const applicant = await this.records.applicants
      .findOneAndUpdate({ _id, stage: { $in: from } }, update, { returnDocument: 'after' })
      .exec();
    if (!applicant) throw wrongStage();
    return applicant;
  }
}

const wrongStage = (stage?: ApplicantStage) =>
  conflict('insurance.errors.stage', stage ? `Not possible: this application is ${stage}` : 'Not possible any more');
