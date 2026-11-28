import { UserRole } from '@common/enums';
import { EMPLOYEE_ROLES, OrganizationTypes } from '@modules/organizations/organizations.enum';
import { User } from '@modules/users/user.model';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';

@Schema({ _id: false })
export class OrganizationSettings {
  // The score that meets the standard; applies at once to every evaluation
  @Prop({ type: Number, min: 1, max: 100, default: 75 })
  passThreshold: number;

  // Speeding threshold copied onto trips planned from now on
  @Prop({ type: Number, min: 5, max: 120, default: 40 })
  speedLimitKmh: number;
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

export const OrganizationSchema = SchemaFactory.createForClass(Organization);

// One owner can't have two organizations with the same name, ignoring case ("Cairo School" = "cairo school").
// Organizations without an owner aren't checked
OrganizationSchema.index(
  { name: 1, organizationOwner: 1 },
  {
    unique: true,
    partialFilterExpression: { organizationOwner: { $type: 'objectId' } },
    collation: { locale: 'en', strength: 2 },
  },
);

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
