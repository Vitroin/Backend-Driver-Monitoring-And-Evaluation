import { VehicleClass, VehicleStatus } from '@common/enums';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type VehicleDocument = HydratedDocument<Vehicle>;

// Ignores case, so "Van 1" and "van 1" count as the same label
export const VEHICLE_COLLATION = { locale: 'en', strength: 2 };

/** What the in-vehicle unit needs to know about the vehicle it is fitted to. */
@Schema({ _id: false })
export class VehicleCalibration {
  @Prop({ type: Number, required: true })
  wheelCircumferenceM: number;

  @Prop({ type: Number, required: true })
  pulsesPerRevolution: number;

  @Prop({ type: String, default: '' })
  imuMounting: string;
}
export const VehicleCalibrationSchema = SchemaFactory.createForClass(VehicleCalibration);

/** A vehicle owned by a driving school or a fleet company. */
@Schema({ timestamps: true })
export class Vehicle {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  // The name staff know it by, e.g. "Van 3" or "Kart GK-01"
  @Prop({ type: String, required: true, trim: true })
  label: string;

  // null for vehicles without one (karts in a closed training area)
  @Prop({ type: String, default: null })
  plate: string | null;

  @Prop({ type: String, default: null })
  manufacturer: string | null;

  @Prop({ type: String, default: null })
  model: string | null;

  @Prop({ type: Number, default: null })
  year: number | null;

  @Prop({ type: String, enum: VehicleStatus, default: VehicleStatus.ACTIVE })
  status: VehicleStatus;

  // Used instead of the organization's speed limit on this vehicle's trips; null = use the organization's
  @Prop({ type: Number, default: null, min: 5, max: 160 })
  speedLimitKmh: number | null;

  // Free text, e.g. "Go-kart"; fleets use the VehicleType values
  @Prop({ type: String, default: null })
  type: string | null;

  // Fleets: what kind of vehicle it is, in the web app's words
  @Prop({ type: String, enum: VehicleClass, default: null })
  vehicleClass: VehicleClass | null;

  @Prop({ type: String, default: null })
  vin: string | null;

  // null = never entered
  @Prop({ type: VehicleCalibrationSchema, default: null })
  calibration: VehicleCalibration | null;

  // ---------- checked when a trip is planned (planning/trip-safety.ts); null = not entered, not checked ----------
  @Prop({ type: Number, default: null, min: 1 })
  maxLoadKg: number | null;

  @Prop({ type: Boolean, default: false })
  hazmatApproved: boolean;

  // Calendar dates, YYYY-MM-DD: the last day the paper is valid
  @Prop({ type: String, default: null })
  registrationExpiresOn: string | null;

  @Prop({ type: String, default: null })
  insuranceExpiresOn: string | null;

  createdAt: Date;
  updatedAt: Date;
}

export const VehicleSchema = SchemaFactory.createForClass(Vehicle);

VehicleSchema.index({ organization: 1, label: 1 }, { unique: true, collation: VEHICLE_COLLATION });

// Only vehicles that have a plate are checked, so any number can have none
VehicleSchema.index(
  { organization: 1, plate: 1 },
  { unique: true, partialFilterExpression: { plate: { $type: 'string' } } },
);
