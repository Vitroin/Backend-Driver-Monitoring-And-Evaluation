import { IncidentAction, IncidentSeverity, IncidentType, ReviewStatus } from '@common/enums';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type IncidentDocument = HydratedDocument<Incident>;

// WGS84 coordinates, as reported by the in-vehicle GPS receiver
@Schema({ _id: false })
export class IncidentLocation {
  @Prop({ required: true, min: -90, max: 90 })
  latitude: number;

  @Prop({ required: true, min: -180, max: 180 })
  longitude: number;
}

const IncidentLocationSchema = SchemaFactory.createForClass(IncidentLocation);

// A staff member's decision about the event. Every event starts PENDING.
@Schema({ _id: false })
export class IncidentReview {
  @Prop({ type: String, enum: ReviewStatus, default: ReviewStatus.PENDING })
  status: ReviewStatus;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  reviewer: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  comment: string | null;

  @Prop({ type: Date, default: null })
  reviewedAt: Date | null;

  // What was done about a confirmed event; null = not recorded
  @Prop({ type: String, enum: IncidentAction, default: null })
  action: IncidentAction | null;
}

const IncidentReviewSchema = SchemaFactory.createForClass(IncidentReview);

// The driver disagrees with the event. Open until staff review the event; that review's status is the answer:
// FALSE_POSITIVE accepts the dispute, CONFIRMED rejects it.
@Schema({ _id: false })
export class IncidentDispute {
  @Prop({ type: String, required: true })
  comment: string;

  @Prop({ type: Date, required: true })
  disputedAt: Date;

  @Prop({ type: Boolean, default: true })
  open: boolean;

  // The staff member's answer to the driver
  @Prop({ type: String, default: null })
  reply: string | null;
}

const IncidentDisputeSchema = SchemaFactory.createForClass(IncidentDispute);

@Schema({ _id: false })
export class IncidentPenalty {
  @Prop({ type: Number, required: true })
  risk: number;

  @Prop({ type: Number, required: true })
  frequency: number;

  @Prop({ type: Number, required: true })
  duration: number;

  @Prop({ type: Number, required: true })
  severity: number;

  @Prop({ type: Number, required: true })
  correlation: number;
}

const IncidentPenaltySchema = SchemaFactory.createForClass(IncidentPenalty);

function organizationIsMissing(this: { organization?: unknown }) {
  return this.organization === undefined;
}

/*
 * One event detected during a trip (e.g. harsh braking, eye closure).
 * The trip report is built from these: event counts per type, points lost per category and the top events.
 */
@Schema({
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class Incident {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Trip', required: true })
  trip: Types.ObjectId;

  // Copied from the trip so a driver's incidents can be queried without going through their trips
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  driver: Types.ObjectId;

  @Prop({ type: String, enum: IncidentType, required: true })
  type: IncidentType;

  // 1 low, 2 medium, 3 high
  @Prop({ type: Number, enum: [IncidentSeverity.LOW, IncidentSeverity.MEDIUM, IncidentSeverity.HIGH], required: true })
  severity: IncidentSeverity;

  // When the event happened (the 12:27 in the report), not when the document was saved
  @Prop({ required: true })
  occurredAt: Date;

  // Copied from the trip, so an organization's incidents can be queried without going through its trips.
  // null for an independent driver; it must be said, so it can't be forgotten for the others
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: [organizationIsMissing, 'organization is required'] })
  organization: Types.ObjectId | null;

  // Where the vehicle was when the event was detected; null without a GPS fix,
  // so the incident is still shown on the timeline but not placed on the map
  @Prop({ type: IncidentLocationSchema, default: null })
  location: IncidentLocation | null;

  // Vehicle speed when the event was detected; null when it wasn't recorded
  @Prop({ type: Number, default: null, min: 0 })
  speedKmh: number | null;

  // Short event clip on Cloudinary; publicId is what you need to delete it after 90 days
  @Prop({ type: String, default: null })
  clipUrl: string | null;

  @Prop({ type: String, default: null })
  clipPublicId: string | null;

  // Stored as a positive number; the report shows it as -5.6
  @Prop({ required: true, min: 0 })
  pointsDeducted: number;

  // 0 when it wasn't recorded
  @Prop({ type: Number, default: 0, min: 0 })
  durationMs: number;

  // false = a second measurement did not agree, so it costs no points (SRS FR-DAC-05)
  @Prop({ type: Boolean, default: true })
  verified: boolean;

  // How strong it was, and from where it counts: m/s², or km/h for speeding. null when it wasn't recorded
  @Prop({ type: Number, default: null })
  peak: number | null;

  @Prop({ type: Number, default: null })
  threshold: number | null;

  // What pointsDeducted was multiplied from (SRS §8.2); null for incidents from before this was stored
  @Prop({ type: IncidentPenaltySchema, default: null })
  penalty: IncidentPenalty | null;

  // A FALSE_POSITIVE event no longer counts toward the trip's score
  @Prop({ type: IncidentReviewSchema, default: () => ({}) })
  review: IncidentReview;

  // null = the driver didn't dispute it; once per event
  @Prop({ type: IncidentDisputeSchema, default: null })
  dispute: IncidentDispute | null;

  createdAt: Date;
  updatedAt: Date;
}

export const IncidentSchema = SchemaFactory.createForClass(Incident);

// A trip's incidents, oldest first (trip map, trip lists, re-scoring)
IncidentSchema.index({ trip: 1, occurredAt: 1 });

// Driver history: a driver's incidents across trips, newest first
IncidentSchema.index({ driver: 1, occurredAt: -1 });

// An organization's / supervisor's incidents, newest first
IncidentSchema.index({ organization: 1, occurredAt: -1 });