import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

// The enums of this module travel to the web app as they are
export enum ApplicantStage {
  INVITED = 'INVITED', // hasn't accepted or refused yet
  RECORDING = 'RECORDING', // accepted, driving the trips
  UNDER_REVIEW = 'UNDER_REVIEW', // the insurer decides
  QUOTED = 'QUOTED',
  INSURED = 'INSURED',
  REFUSED = 'REFUSED', // by the client
  DECLINED = 'DECLINED', // by the insurer
  WITHDRAWN = 'WITHDRAWN', // stopped by the insurer
}
export enum ApplicantActivityKind {
  CREATED = 'CREATED',
  INVITATION_RESENT = 'INVITATION_RESENT',
  CONSENTED = 'CONSENTED',
  REFUSED = 'REFUSED',
  ASSESSMENT_COMPLETED = 'ASSESSMENT_COMPLETED',
  RENEWAL_STARTED = 'RENEWAL_STARTED',
  QUOTED = 'QUOTED',
  DECLINED = 'DECLINED',
  POLICY_ISSUED = 'POLICY_ISSUED',
  WITHDRAWN = 'WITHDRAWN',
  ACCIDENT_REPORTED = 'ACCIDENT_REPORTED',
}

/** One line of a timeline. `by` is null for what Sahi did on its own. */
@Schema({ _id: false })
export class Activity<Kind extends string = string> {
  @Prop({ type: Date, required: true })
  at: Date;

  @Prop({ type: String, required: true })
  kind: Kind;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  by: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  note: string | null;
}
export const ActivitySchema = SchemaFactory.createForClass(Activity);

@Schema({ _id: false })
export class UnderwritingDecision {
  @Prop({ type: String, enum: ['QUOTE', 'DECLINE'], required: true })
  outcome: 'QUOTE' | 'DECLINE';

  @Prop({ type: String, default: null })
  note: string | null;

  @Prop({ type: Date, required: true })
  decidedAt: Date;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  decidedBy: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, default: null })
  assessment: Types.ObjectId | null;
}

/** The insurer's own price. Sahi never computes or suggests one. */
@Schema({ _id: false })
export class Quote {
  @Prop({ type: String, required: true })
  reference: string;

  @Prop({ type: Number, required: true })
  premium: number;

  @Prop({ type: String, required: true })
  currency: string;

  // Calendar date, the last day it is valid
  @Prop({ type: String, required: true })
  validUntil: string;

  @Prop({ type: Date, required: true })
  issuedAt: Date;

  @Prop({ type: SchemaTypes.ObjectId, default: null })
  assessment: Types.ObjectId | null;
}

@Schema({ _id: false })
export class Policy {
  @Prop({ type: String, required: true })
  number: string;

  // Calendar dates
  @Prop({ type: String, required: true })
  startsOn: string;

  @Prop({ type: String, required: true })
  renewsOn: string;

  @Prop({ type: Date, required: true })
  issuedAt: Date;
}

/** A person applying to an insurance company, from the invitation to the policy. */
@Schema({ timestamps: true })
export class InsuranceApplicant {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  // Their own account: a DRIVER in the insurer's organization
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, unique: true })
  driver: Types.ObjectId;

  @Prop({ type: String, required: true })
  car: string;

  @Prop({ type: String, enum: ApplicantStage, default: ApplicantStage.INVITED })
  stage: ApplicantStage;

  @Prop({ type: SchemaFactory.createForClass(UnderwritingDecision), default: null })
  decision: UnderwritingDecision | null;

  @Prop({ type: SchemaFactory.createForClass(Quote), default: null })
  quote: Quote | null;

  @Prop({ type: SchemaFactory.createForClass(Policy), default: null })
  policy: Policy | null;

  @Prop({ type: [ActivitySchema], default: [] })
  activity: Activity<ApplicantActivityKind>[];

  createdAt: Date;
}
export type ApplicantDocument = HydratedDocument<InsuranceApplicant>;
export const InsuranceApplicantSchema = SchemaFactory.createForClass(InsuranceApplicant);
InsuranceApplicantSchema.index({ organization: 1, createdAt: -1 });
// Ignores case, so "P-1" and "p-1" are the same policy
InsuranceApplicantSchema.index(
  { organization: 1, 'policy.number': 1 },
  {
    name: 'one_policy_number',
    unique: true,
    collation: { locale: 'en', strength: 2 },
    partialFilterExpression: { 'policy.number': { $type: 'string' } },
  },
);
