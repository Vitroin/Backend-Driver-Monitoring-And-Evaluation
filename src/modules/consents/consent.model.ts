import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';

export enum ConsentStatus {
  PENDING = 'pending', // the insurer asked, the driver hasn't answered
  ACTIVE = 'active', // the driver accepted: the insurer can see their scores
  REFUSED = 'refused',
  CANCELLED = 'cancelled', // accepted once, then the driver stopped sharing
}

/**
 * An insurance company asking to see a driver's scores, and the driver's answer. Never deleted, so there is always
 * a record of who had access and when. Asking again creates a new one.
 */
@Schema()
export class Consent {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  driver: Types.ObjectId;

  // The insurance company, not the driver's own organization
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  // The insurer's employee who asked
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  requestedBy: Types.ObjectId;

  @Prop({ type: String, enum: ConsentStatus, default: ConsentStatus.PENDING })
  status: ConsentStatus;

  @Prop({ type: Date, default: Date.now })
  requestedAt: Date;

  // When the driver accepted; null = they never did
  @Prop({ type: Date, default: null })
  acceptedAt: Date | null;

  // When the driver refused or cancelled; null = still pending or active
  @Prop({ type: Date, default: null })
  endedAt: Date | null;
}

export const ConsentSchema = SchemaFactory.createForClass(Consent);

// Only one pending or active consent per driver and insurer, even if two requests arrive together
ConsentSchema.index(
  { driver: 1, organization: 1 },
  { name: 'one_open_consent', unique: true, partialFilterExpression: { endedAt: null } },
);

// A driver's consents, newest first
ConsentSchema.index({ driver: 1, requestedAt: -1 });
