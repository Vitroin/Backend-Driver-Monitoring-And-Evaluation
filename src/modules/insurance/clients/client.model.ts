import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';

export enum ClientStatus {
  INVITED = 'invited', // registered; the client hasn't accepted or refused yet
  IN_PROGRESS = 'in_progress', // accepted; hasn't finished the required trips yet
  UNDER_REVIEW = 'under_review', // drove all the trips; the insurer decides
  DECLINED = 'declined', // the insurer said no
  OFFERED = 'offered', // the insurer set a price; the client hasn't answered yet
  INSURED = 'insured', // the client accepted the price
  REFUSED = 'refused', // the client said no, to the terms or to the price
  STOPPED = 'stopped', // the client accepted, then changed their mind
  WITHDRAWN = 'withdrawn', // stopped by the insurer
}

/** A person applying to an insurance company, and what the company asks of them. */
@Schema({ timestamps: true })
export class InsuranceClient {
  // The insurance company
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  // The client's own account: a DRIVER in the insurer's organization
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, unique: true })
  driver: Types.ObjectId;

  // The car to insure, as the insurer describes it
  @Prop({ type: String, required: true })
  car: string;

  // How many trips the client must drive before the insurer gets the report
  @Prop({ type: Number, required: true })
  requiredTrips: number;

  // Shorter trips don't count
  @Prop({ type: Number, required: true })
  minTripKm: number;

  @Prop({ type: String, enum: ClientStatus, default: ClientStatus.INVITED })
  status: ClientStatus;

  // When the client accepted the terms above; null = they never did
  @Prop({ type: Date, default: null })
  acceptedAt: Date | null;

  // The employee who set the price or declined
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  decidedBy: Types.ObjectId | null;

  // Set by the insurer alone; null = no offer yet
  @Prop({ type: Number, default: null })
  yearlyPriceEgp: number | null;

  // Shown to the client; null = not declined
  @Prop({ type: String, default: null })
  declineReason: string | null;

  // First and last insured day in Egypt, "YYYY-MM-DD"; null = never insured
  @Prop({ type: String, default: null })
  insuredFrom: string | null;

  @Prop({ type: String, default: null })
  insuredUntil: string | null;

  createdAt: Date;
}

export const InsuranceClientSchema = SchemaFactory.createForClass(InsuranceClient);

// An insurer's clients, newest first
InsuranceClientSchema.index({ organization: 1, createdAt: -1 });
