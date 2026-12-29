import { ComplianceFlag, IncidentSeverity, IncidentType } from '@common/enums';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

// Both travel to the web app as they are
export enum ExceptionKind {
  SEVERE_INCIDENT = 'SEVERE_INCIDENT',
  HAZMAT_INCIDENT = 'HAZMAT_INCIDENT',
  DISPUTE = 'DISPUTE',
  COMPLIANCE = 'COMPLIANCE',
  DEFECT = 'DEFECT',
}
export enum ExceptionOutcome {
  COACHED = 'COACHED',
  WARNED = 'WARNED',
  NO_ACTION = 'NO_ACTION',
  FALSE_DETECTION = 'FALSE_DETECTION',
  UPHELD = 'UPHELD',
  DISMISSED = 'DISMISSED',
  NOTED = 'NOTED',
  FIXED = 'FIXED',
  NOT_A_DEFECT = 'NOT_A_DEFECT',
  SENT_TO_MAINTENANCE = 'SENT_TO_MAINTENANCE',
  TAKEN_OUT_OF_SERVICE = 'TAKEN_OUT_OF_SERVICE',
}

const { COACHED, WARNED, NO_ACTION, FALSE_DETECTION, UPHELD, DISMISSED, NOTED } = ExceptionOutcome;
const { FIXED, NOT_A_DEFECT, SENT_TO_MAINTENANCE, TAKEN_OUT_OF_SERVICE } = ExceptionOutcome;
/** How each kind may be closed. */
export const OUTCOMES: Record<ExceptionKind, ExceptionOutcome[]> = {
  [ExceptionKind.SEVERE_INCIDENT]: [COACHED, WARNED, NO_ACTION, FALSE_DETECTION],
  [ExceptionKind.HAZMAT_INCIDENT]: [COACHED, WARNED, NO_ACTION, FALSE_DETECTION],
  [ExceptionKind.DISPUTE]: [UPHELD, DISMISSED],
  [ExceptionKind.COMPLIANCE]: [NOTED],
  [ExceptionKind.DEFECT]: [FIXED, NOT_A_DEFECT, SENT_TO_MAINTENANCE, TAKEN_OUT_OF_SERVICE],
};

/** Something in a fleet that needs a manager. Nothing waits for it: trips and scores go on. */
@Schema()
export class FleetException {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  @Prop({ type: String, enum: ExceptionKind, required: true })
  kind: ExceptionKind;

  @Prop({ type: Date, required: true })
  openedAt: Date;

  // Raised on a trip with hazardous goods: listed first
  @Prop({ type: Boolean, default: false })
  hazmat: boolean;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Trip', default: null })
  trip: Types.ObjectId | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Incident', default: null })
  event: Types.ObjectId | null;

  @Prop({ type: String, enum: IncidentType, default: null })
  eventType: IncidentType | null;

  @Prop({ type: Number, enum: [1, 2, 3], default: null })
  severity: IncidentSeverity | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Defect', default: null })
  defect: Types.ObjectId | null;

  // In the web app's words
  @Prop({ type: String, default: null })
  defectArea: string | null;

  @Prop({ type: [String], enum: ComplianceFlag, default: [] })
  flags: ComplianceFlag[];

  // Whom it is about; for a defect, who reported it
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  driver: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Vehicle', default: null })
  vehicle: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  vehicleLabel: string | null;

  // The driver's words: why they dispute it, or what is wrong with the vehicle
  @Prop({ type: String, default: null })
  comment: string | null;

  @Prop({ type: Date, default: null })
  closedAt: Date | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  closedBy: Types.ObjectId | null;

  @Prop({ type: String, enum: ExceptionOutcome, default: null })
  outcome: ExceptionOutcome | null;

  // For staff only, except on a dispute: then it is the answer to the driver
  @Prop({ type: String, default: null })
  note: string | null;
}
export type FleetExceptionDocument = HydratedDocument<FleetException>;
export const FleetExceptionSchema = SchemaFactory.createForClass(FleetException);
FleetExceptionSchema.index({ organization: 1, closedAt: 1, openedAt: -1 });
// A trip that is processed twice raises each exception once
FleetExceptionSchema.index(
  { trip: 1, kind: 1, event: 1 },
  { name: 'once_per_trip', unique: true, partialFilterExpression: { trip: { $type: 'objectId' } } },
);
