import type { AssessmentRequirements } from '@modules/organizations/fleet-policy';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export enum AssessmentKind {
  INITIAL = 'INITIAL',
  RENEWAL = 'RENEWAL',
}
export enum AssessmentStatus {
  INVITED = 'INVITED', // asked, no answer yet
  RECORDING = 'RECORDING', // accepted
  COMPLETED = 'COMPLETED',
  REFUSED = 'REFUSED', // by the client
  WITHDRAWN = 'WITHDRAWN', // by the insurer
}

/**
 * The trips an insurer asks a client to drive. The trips point at it (Trip.assessment), so the insurer sees the ones
 * the client started for it and no others.
 */
@Schema({ timestamps: true })
export class InsuranceAssessment {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'InsuranceApplicant', required: true, index: true })
  applicant: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  driver: Types.ObjectId;

  @Prop({ type: String, enum: AssessmentKind, required: true })
  kind: AssessmentKind;

  @Prop({ type: String, enum: AssessmentStatus, default: AssessmentStatus.INVITED })
  status: AssessmentStatus;

  // Copied from the insurer's settings, so changing those never changes what the client agreed to
  @Prop({ type: { requiredTrips: Number, minTripKm: Number }, _id: false, required: true })
  requirements: AssessmentRequirements;

  @Prop({ type: Date, default: null })
  consentedAt: Date | null;

  @Prop({ type: Date, default: null })
  completedAt: Date | null;

  createdAt: Date;
}
export type AssessmentDocument = HydratedDocument<InsuranceAssessment>;
export const InsuranceAssessmentSchema = SchemaFactory.createForClass(InsuranceAssessment);
InsuranceAssessmentSchema.index({ organization: 1, status: 1, createdAt: -1 });
