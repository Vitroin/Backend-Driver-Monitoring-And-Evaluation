import {
  AlertMode,
  ComplianceFlag,
  TripOrigin,
  EvaluationResult,
  IncidentType,
  TripRisk,
  TripSource,
  TripStatus,
} from '@common/enums';
import { Incident } from '@modules/incidents/incidents.model';
import { Organization } from '@modules/organizations/organization.model';
import { User } from '@modules/users/user.model';
import { Vehicle } from '@modules/vehicles/vehicle.model';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { riskForScore } from './helpers/trip-scoring';

export type TripDocument = HydratedDocument<Trip>;

// An evaluator's pass/fail verdict on the trip. A new decision replaces the old one.
@Schema({ _id: false })
export class TripDecision {
  @Prop({ required: true, type: String, enum: EvaluationResult })
  result: EvaluationResult;

  @Prop({ type: String, default: '' })
  notes: string;

  @Prop({ required: true, type: SchemaTypes.ObjectId, ref: User.name })
  evaluator: Types.ObjectId;

  @Prop({ required: true, type: Date })
  decidedAt: Date;
}
export const TripDecisionSchema = SchemaFactory.createForClass(TripDecision);

/** The job of a fleet trip: what is carried and where. */
@Schema({ _id: false })
export class TripDeclaration {
  @Prop({ type: Boolean, required: true })
  loaded: boolean;

  // One of the company's own categories; null when empty
  @Prop({ type: String, default: null })
  cargoCategory: string | null;

  @Prop({ type: Boolean, default: false })
  hazmat: boolean;

  @Prop({ type: Number, default: null })
  hazardClass: number | null;

  @Prop({ type: Number, default: null })
  weightKg: number | null;

  @Prop({ type: String, default: null })
  reference: string | null;

  @Prop({ type: String, default: null })
  destination: string | null;

  @Prop({ type: String, default: null })
  notes: string | null;
}
export const TripDeclarationSchema = SchemaFactory.createForClass(TripDeclaration);

/** Which incidents a trip was checked for, so "none found" is never confused with "not measured". */
@Schema({ _id: false })
export class TripDetection {
  // The thresholds that were used
  @Prop({ required: true, type: String })
  parametersVersion: string;

  @Prop({ type: [String], enum: IncidentType, default: [] })
  evaluated: IncidentType[];

  @Prop({ type: [String], enum: IncidentType, default: [] })
  notEvaluated: IncidentType[];
}
export const TripDetectionSchema = SchemaFactory.createForClass(TripDetection);

@Schema()
export class TripSpeeds {
  time: string;
  speed: number;
}

@Schema()
export class TripAcclerations {
  time: string;
  acceleration: number;
}

@Schema()
export class TripSteerings {
  time: string;
  steeringWheelAngle: number;
}

function organizationIsMissing(this: { organization?: unknown }) {
  return this.organization === undefined;
}

/*
 * One drive by one driver. Measurements and the score stay null until the trip has been processed,
 * so a planned trip shows "—" instead of 0 and doesn't pull the driver's averages down.
 */
@Schema({
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class Trip {
  // Human-readable id shown in the list, e.g. T-24013
  @Prop({ required: true, unique: true })
  code: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: User.name, required: true })
  driver: Types.ObjectId;

  // Virtual, populated from Incident.trip (see TripSchema.virtual below)
  incidents?: Incident[];

  // Copied from the driver so an organization's trips can be listed with one query.
  // null for an independent driver; it must be said, so it can't be forgotten for the others
  @Prop({
    type: SchemaTypes.ObjectId,
    ref: Organization.name,
    required: [organizationIsMissing, 'organization is required'],
  })
  organization: Types.ObjectId | null;

  @Prop({ type: String, enum: TripSource, default: TripSource.CAR })
  source: TripSource;

  // null until the trip was checked for incidents
  @Prop({ type: TripDetectionSchema, default: null })
  detection: TripDetection | null;

  // The vehicle's label when the trip was planned, so a rename doesn't change old reports
  @Prop({ required: true })
  vehicle: string;

  // null for trips from before vehicles existed
  @Prop({ type: SchemaTypes.ObjectId, ref: Vehicle.name, default: null })
  vehicleId: Types.ObjectId | null;

  @Prop({ type: String, enum: AlertMode, default: AlertMode.STANDARD })
  alertMode: AlertMode;

  @Prop({ type: String, enum: TripOrigin, default: TripOrigin.ASSIGNED })
  origin: TripOrigin;

  // Fleets: the job; null when nobody described it
  @Prop({ type: TripDeclarationSchema, default: null })
  declaration: TripDeclaration | null;

  // Fleets: the driver declared the trip, or confirmed the job they were given. Always true elsewhere
  @Prop({ type: Boolean, default: true })
  declarationConfirmed: boolean;

  @Prop({ type: SchemaTypes.ObjectId, ref: User.name, default: null })
  declaredBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  declaredAt: Date | null;

  // Fleets: the rules this trip broke, found when it was processed
  @Prop({ type: [String], enum: ComplianceFlag, default: [] })
  flags: ComplianceFlag[];

  // The insurance assessment the client started this trip for
  @Prop({ type: SchemaTypes.ObjectId, ref: 'InsuranceAssessment', default: null })
  assessment: Types.ObjectId | null;

  // When recording stopped; null before that
  @Prop({ type: Date, default: null })
  stoppedAt: Date | null;

  @Prop({ required: true, type: String, enum: TripStatus, default: TripStatus.PLANNED })
  status: TripStatus;

  // Planned start while the trip is PLANNED, actual start once recording begins
  @Prop({ required: true })
  startedAt: Date;

  // Set when the trip is planned; speeding incidents are measured against it
  @Prop({ type: Number, default: null })
  speedLimitKmh: number | null;

  @Prop({ type: Number, default: null })
  durationSeconds: number | null;

  @Prop({ type: Number, default: null })
  distanceKm: number | null;

  @Prop({ type: Number, default: null })
  averageSpeedKmh: number | null;

  @Prop({ type: Number, default: null })
  topSpeedKmh: number | null;

  // Incidents that count toward the score (dismissed ones excluded)
  @Prop({ type: Number, default: null })
  eventsCount: number | null;

  // 100 minus the pointsDeducted of the trip's counted incidents
  @Prop({ type: Number, default: null, min: 0, max: 100 })
  score: number | null;

  // Virtual, derived from score (see TripSchema.virtual below)
  risk: TripRisk | null;

  // null until an evaluator decides (PATCH /trips/:tripId/decision)
  @Prop({ type: TripDecisionSchema, default: null })
  decision: TripDecision | null;

  createdAt: Date;
  updatedAt: Date;

  // ---------- motion signals ----------
  @Prop({ type: Number, default: 45 })
  tripSpeedLimits?: number;

  @Prop({ type: TripSteerings, default: [] })
  steeringWheelAngle?: TripSteerings[];

  @Prop({ type: TripSpeeds, default: [] })
  tripSpeeds?: TripSpeeds[];

  @Prop({ type: TripAcclerations, default: [] })
  tripAccelerations?: TripAcclerations[];
}

export const TripSchema = SchemaFactory.createForClass(Trip);

TripSchema.virtual('risk').get(function (this: TripDocument): TripRisk | null {
  return typeof this.score === 'number' ? riskForScore(this.score) : null;
});
// A driver's trips, newest first (trip list and progress page)
TripSchema.index({ driver: 1, startedAt: -1 });

// All trips in an organization, newest first (analysts / instructors)
TripSchema.index({ organization: 1, startedAt: -1 });

// The trips of an insurance assessment
TripSchema.index({ assessment: 1, startedAt: 1 }, { partialFilterExpression: { assessment: { $type: 'objectId' } } });
// A vehicle's trips, newest first
TripSchema.index({ vehicleId: 1, startedAt: -1 });

// A driver records one trip at a time, even if Start is pressed twice
TripSchema.index(
  { driver: 1 },
  { name: 'one_recording_trip', unique: true, partialFilterExpression: { status: TripStatus.RECORDING } },
);

// A driver's evaluated trips, newest decision first (GET /drivers/:driverId/evaluations)
TripSchema.index(
  { driver: 1, 'decision.decidedAt': -1 },
  { partialFilterExpression: { decision: { $type: 'object' } } },
);

TripSchema.virtual('incidents', {
  ref: Incident.name,
  localField: '_id',
  foreignField: 'trip',
  options: { sort: { occurredAt: 1 } },
  autopopulate: true,
});

TripSchema.plugin(require('mongoose-autopopulate'));
