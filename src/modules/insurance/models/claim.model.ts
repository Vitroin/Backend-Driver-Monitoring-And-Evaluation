import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { Activity, ActivitySchema } from './applicant.model';

export enum AccidentSeverity {
  MINOR = 'MINOR', // damage only
  SERIOUS = 'SERIOUS', // the car can't be driven
  INJURY = 'INJURY',
}
export enum ClaimStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
}
export enum ClaimFinding {
  NOT_AT_FAULT = 'NOT_AT_FAULT',
  PARTLY_AT_FAULT = 'PARTLY_AT_FAULT',
  AT_FAULT = 'AT_FAULT',
  INCONCLUSIVE = 'INCONCLUSIVE',
}
export enum ClaimActivityKind {
  REPORTED = 'REPORTED',
  EVIDENCE_VIEWED = 'EVIDENCE_VIEWED',
  CLOSED = 'CLOSED',
  REOPENED = 'REOPENED',
}

/** Written by claims staff, for claims staff. The client never sees it. */
@Schema()
export class ClaimNote {
  _id: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  author: Types.ObjectId;

  @Prop({ type: Date, required: true })
  at: Date;

  @Prop({ type: String, required: true })
  text: string;
}

/** An accident of an insured client, and what the insurer found out about it. */
@Schema()
export class InsuranceClaim {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  // CL-2026-0001, counted per insurer
  @Prop({ type: String, required: true })
  reference: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'InsuranceApplicant', required: true, index: true })
  applicant: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  driver: Types.ObjectId;

  @Prop({ type: String, required: true })
  policyNumber: string;

  // The trip that was recorded at that moment; the only one claims staff can open
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Trip', default: null })
  trip: Types.ObjectId | null;

  @Prop({ type: Date, required: true })
  occurredAt: Date;

  @Prop({ type: String, required: true })
  location: string;

  @Prop({ type: String, enum: AccidentSeverity, required: true })
  severity: AccidentSeverity;

  @Prop({ type: Boolean, required: true })
  thirdParty: boolean;

  @Prop({ type: String, required: true })
  description: string;

  @Prop({ type: Date, required: true })
  reportedAt: Date;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  reportedBy: Types.ObjectId;

  @Prop({ type: String, enum: ClaimStatus, default: ClaimStatus.OPEN })
  status: ClaimStatus;

  @Prop({ type: String, enum: ClaimFinding, default: null })
  finding: ClaimFinding | null;

  @Prop({ type: Date, default: null })
  closedAt: Date | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  closedBy: Types.ObjectId | null;

  @Prop({ type: [SchemaFactory.createForClass(ClaimNote)], default: [] })
  notes: ClaimNote[];

  @Prop({ type: [ActivitySchema], default: [] })
  activity: Activity<ClaimActivityKind>[];
}
export type ClaimDocument = HydratedDocument<InsuranceClaim>;
export const InsuranceClaimSchema = SchemaFactory.createForClass(InsuranceClaim);
InsuranceClaimSchema.index({ organization: 1, reference: 1 }, { unique: true });
// One accident is reported once, even if Send is pressed twice
InsuranceClaimSchema.index({ driver: 1, occurredAt: -1 }, { name: 'one_claim_per_accident', unique: true });
