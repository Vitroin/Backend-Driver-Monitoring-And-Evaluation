import { calendarDateSchema, emailSchema, fullNameSchema, objectIdSchema } from '@common/types';
import { z } from 'zod';
import { ApplicantStage } from './models/applicant.model';
import { AssessmentStatus } from './models/assessment.model';
import { AccidentSeverity, ClaimFinding, ClaimStatus } from './models/claim.model';

const DAY_MS = 24 * 60 * 60 * 1000;
const REPORT_WITHIN_DAYS = 90;
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

export const applicantsQuerySchema = z.strictObject({ stage: z.enum(ApplicantStage).optional() });
export type ApplicantsQueryDto = z.infer<typeof applicantsQuerySchema>;
export const assessmentsQuerySchema = z.strictObject({ status: z.enum(AssessmentStatus).optional() });
export type AssessmentsQueryDto = z.infer<typeof assessmentsQuerySchema>;
export const claimsQuerySchema = z.strictObject({ status: z.enum(ClaimStatus).optional() });
export type ClaimsQueryDto = z.infer<typeof claimsQuerySchema>;

export const newApplicantSchema = z.strictObject({ name: fullNameSchema, email: emailSchema, car: text(2, 80) });
export type NewApplicantDto = z.infer<typeof newApplicantSchema>;

export const withdrawSchema = z.strictObject({ note: text(0, 500).default('') });
export type WithdrawDto = z.infer<typeof withdrawSchema>;

export const decisionSchema = z.strictObject({
  outcome: z.enum(['QUOTE', 'DECLINE']),
  note: text(0, 1000).default(''),
  quote: z
    .strictObject({
      reference: text(2, 40),
      premium: z.number().positive().max(10_000_000),
      currency: z.enum(['EGP', 'USD', 'EUR']),
      validUntil: calendarDateSchema,
    })
    .nullable()
    .default(null),
});
export type DecisionDto = z.infer<typeof decisionSchema>;

export const policySchema = z.strictObject({
  number: text(2, 40),
  startsOn: calendarDateSchema,
  renewsOn: calendarDateSchema,
});
export type PolicyDto = z.infer<typeof policySchema>;

export const accidentSchema = z.strictObject({
  occurredAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .refine((at) => at.getTime() <= Date.now() + CLOCK_TOLERANCE_MS, { message: 'Must not be in the future' })
    .refine((at) => at.getTime() >= Date.now() - REPORT_WITHIN_DAYS * DAY_MS, {
      message: `Must be in the last ${REPORT_WITHIN_DAYS} days`,
    }),
  location: text(2, 120),
  severity: z.enum(AccidentSeverity),
  thirdParty: z.boolean(),
  description: text(10, 2000),
});
export type AccidentDto = z.infer<typeof accidentSchema>;

export const registerClaimSchema = accidentSchema.extend({ applicantId: objectIdSchema });
export type RegisterClaimDto = z.infer<typeof registerClaimSchema>;

export const claimNoteSchema = z.strictObject({ note: text(2, 2000) });
export type ClaimNoteDto = z.infer<typeof claimNoteSchema>;
export const reopenSchema = z.strictObject({ note: text(5, 2000) });
export type ReopenDto = z.infer<typeof reopenSchema>;
export const outcomeSchema = z.strictObject({ finding: z.enum(ClaimFinding), note: text(5, 2000) });
export type OutcomeDto = z.infer<typeof outcomeSchema>;
