import type { AssessmentRequirements, FleetPolicy } from './fleet-policy';
import { UserRole } from '@common/enums';
import { EMPLOYEE_ROLES, OrganizationTypes } from '@modules/organizations/organizations.enum';
import { User } from '@modules/users/user.model';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

/** What a fleet company carries and its driving-time limits. */
@Schema({ _id: false })
class FleetPolicySettings implements FleetPolicy {
  @Prop({ type: [String], required: true })
  cargoCategories: string[];

  @Prop({ type: Boolean, required: true })
  carriesHazmat: boolean;

  @Prop({ type: Number, required: true })
  parkedLimitMin: number;

  @Prop({ type: Number, required: true })
  continuousDrivingLimitMin: number;

  @Prop({ type: Number, required: true })
  breakMin: number;

  @Prop({ type: Number, required: true })
  dailyDrivingLimitMin: number;
}

/** What an insurer asks a client to drive. */
@Schema({ _id: false })
class AssessmentSettings implements AssessmentRequirements {
  @Prop({ type: Number, required: true })
  requiredTrips: number;

  @Prop({ type: Number, required: true })
  minTripKm: number;
}

@Schema({ _id: false })
export class OrganizationSettings {
  // The score that meets the standard; applies at once to every evaluation
  @Prop({ type: Number, min: 1, max: 100, default: 75 })
  passThreshold: number;

  // Speeding threshold copied onto trips planned from now on
  @Prop({ type: Number, min: 5, max: 120, default: 40 })
  speedLimitKmh: number;

  // null = never changed, so the defaults in fleet-policy.ts apply
  @Prop({ type: SchemaFactory.createForClass(FleetPolicySettings), default: null })
  fleet: FleetPolicy | null;

  @Prop({ type: SchemaFactory.createForClass(AssessmentSettings), default: null })
  assessment: AssessmentRequirements | null;
}
export const OrganizationSettingsSchema = SchemaFactory.createForClass(OrganizationSettings);

@Schema({ timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class Organization {
  @Prop({ required: true })
  name: string;

  // @Prop({ required: true, unique: true, index: true })
  // slug: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  organizationOwner: Types.ObjectId | null;

  @Prop({ type: String, enum: OrganizationTypes })
  organizationType: OrganizationTypes;

  organizationDrivers?: User[];

  @Prop({ type: OrganizationSettingsSchema, default: () => ({}) })
  settings: OrganizationSettings;

  organizationEmployees?: User[];
}

export type OrganizationDocument = HydratedDocument<Organization>;
export const OrganizationSchema = SchemaFactory.createForClass(Organization);

// Two organizations of the same type can't have the same name, ignoring case ("Cairo School" = "cairo school")
OrganizationSchema.index({ organizationType: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

OrganizationSchema.virtual('organizationDrivers', {
  ref: User.name,
  localField: '_id',
  foreignField: 'organization', // the field on User that points at the organization
  match: { role: UserRole.DRIVER }, // only drivers
  options: { sort: { fullName: 1 } }, // users have no occurredAt
});

// The organization's employees (instructors, analysts), by name. The owner is not included.
OrganizationSchema.virtual('organizationEmployees', {
  ref: User.name,
  localField: '_id',
  foreignField: 'organization',
  match: { role: { $in: Object.values(EMPLOYEE_ROLES) } },
  options: { sort: { fullName: 1 } },
});
