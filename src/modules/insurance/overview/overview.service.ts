import { Permission } from '@common/enums';
import { notFound } from '@common/errors';
import { egyptDay } from '@common/types';
import { effectivePermissions, type Viewer } from '@modules/access';
import { ConsentsService } from '@modules/consents/consents.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { TripsWebService } from '@modules/trips/web/trips-web.service';
import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { InsuranceRecordsService } from '../insurance-records.service';
import { ApplicantStage } from '../models/applicant.model';
import { AssessmentStatus } from '../models/assessment.model';
import { ClaimFinding, ClaimStatus } from '../models/claim.model';

const DAY_MS = 24 * 60 * 60 * 1000;
const RENEWAL_DAYS = 30;
const QUOTE_DAYS = 7;
const STALE_CLAIM_DAYS = 14;
const LISTED = 5;

const inDays = (days: number) => new Date(Date.now() + days * DAY_MS);

/** The insurer's home page, a client's risk profile and the scores other companies' drivers share. */
@Injectable()
export class InsuranceOverviewService {
  constructor(
    private readonly records: InsuranceRecordsService,
    private readonly consentsService: ConsentsService,
    private readonly tripsWebService: TripsWebService,
  ) {}

  /** What the employee isn't allowed to see is null. */
  async overview(employee: Viewer) {
    const organization = requireOrganization(employee.organization);
    const held = effectivePermissions(employee);
    await this.records.refresh({ organization });
    const [applications, claims] = await Promise.all([
      held.includes(Permission.DRIVERS_VIEW) ? this.applications(organization) : NO_APPLICATIONS,
      held.includes(Permission.CLAIMS_MANAGE) ? this.claims(organization) : NO_CLAIMS,
    ]);
    return { ...applications, ...claims };
  }

  /** How a client drives and their claims, side by side and never merged. */
  async driver(employee: Viewer, driver: Types.ObjectId) {
    const organization = requireOrganization(employee.organization);
    await this.records.refresh({ organization, driver });
    const applicant = await this.records.applicants.findOne({ driver, organization }).exec();
    if (!applicant) throw notFound('Client not found');
    const assessments = await this.records.assessmentsOf(applicant._id);
    const latest = assessments.find(({ status }) => status === AssessmentStatus.COMPLETED);
    const [described, detail, all, claims] = await Promise.all([
      this.records.describeApplicant(applicant),
      latest ? this.records.describeDetail(latest) : null,
      this.records.describeAssessments(assessments),
      this.records.claimsOf(applicant._id).then((found) => this.records.describeClaims(found)),
    ]);
    return { driver: described.driver, applicant: described, latest: detail, assessments: all, claims };
  }

  /** Drivers of other companies who let this insurer see their scores. Totals only, never a trip. */
  async sharedProfiles(employee: Viewer) {
    const consents = await this.consentsService.findActive(requireOrganization(employee.organization));
    const profiles = await Promise.all(
      consents.map(async ({ driver, acceptedAt }) => {
        const profile = await this.tripsWebService.riskProfile(driver);
        return profile && { ...profile, consentedAt: acceptedAt!.toISOString() };
      }),
    );
    return profiles.filter((profile) => profile !== null);
  }

  async sharedProfile(employee: Viewer, driverId: Types.ObjectId) {
    const profile = (await this.sharedProfiles(employee)).find(({ driver }) => driver._id === driverId.toString());
    if (!profile) throw notFound('This driver does not share their scores with you', 'insurance.errors.noConsent');
    return profile;
  }

  private async applications(organization: Types.ObjectId) {
    const today = egyptDay(new Date());
    const applicants = await this.records.applicants
      .find({ organization }, { stage: 1, policy: 1, quote: 1 })
      .lean()
      .exec();
    const completed = await this.records.assessments
      .find({ organization, status: AssessmentStatus.COMPLETED })
      .sort({ completedAt: -1 })
      .limit(LISTED)
      .exec();
    const policies = applicants.flatMap(({ policy }) => policy ?? []);
    const [renewalLimit, quoteLimit] = [egyptDay(inDays(RENEWAL_DAYS)), egyptDay(inDays(QUOTE_DAYS))];
    return {
      pipeline: countBy(
        Object.values(ApplicantStage),
        applicants.map(({ stage }) => stage),
      ),
      activePolicies: policies.filter(({ startsOn, renewsOn }) => startsOn <= today && renewsOn >= today).length,
      renewalsDue: policies.filter(({ renewsOn }) => renewsOn >= today && renewsOn <= renewalLimit).length,
      quotesExpiring: applicants.filter(
        ({ stage, quote }) =>
          stage === ApplicantStage.QUOTED && !!quote && quote.validUntil >= today && quote.validUntil <= quoteLimit,
      ).length,
      recentAssessments: await this.records.describeAssessments(completed),
    };
  }

  private async claims(organization: Types.ObjectId) {
    const [open, stale, closed, recent] = await Promise.all([
      this.records.claims.countDocuments({ organization, status: ClaimStatus.OPEN }).exec(),
      this.records.claims
        .countDocuments({ organization, status: ClaimStatus.OPEN, reportedAt: { $lt: inDays(-STALE_CLAIM_DAYS) } })
        .exec(),
      this.records.claims
        .find({ organization, closedAt: { $gte: inDays(-365) } }, { finding: 1 })
        .lean()
        .exec(),
      this.records.claims.find({ organization }).sort({ reportedAt: -1 }).limit(LISTED).exec(),
    ]);
    return {
      openClaims: open,
      staleClaims: stale,
      findings: countBy(
        Object.values(ClaimFinding),
        closed.flatMap(({ finding }) => finding ?? []),
      ),
      recentClaims: await this.records.describeClaims(recent),
    };
  }
}

const NO_APPLICATIONS = {
  pipeline: null,
  activePolicies: 0,
  renewalsDue: 0,
  quotesExpiring: 0,
  recentAssessments: null,
};
const NO_CLAIMS = { openClaims: null, staleClaims: 0, findings: null, recentClaims: null };

const countBy = <T extends string>(keys: T[], values: T[]) =>
  Object.fromEntries(keys.map((key) => [key, values.filter((value) => value === key).length])) as Record<T, number>;
