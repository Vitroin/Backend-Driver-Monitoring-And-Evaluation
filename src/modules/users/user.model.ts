import { Language, Permission, UserGender } from '@common/enums';
import { UserRole } from '@common/enums/user/user_roles.enum';
import { UserStatus } from '@common/enums/user/user_status.enum';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({
  timestamps: true,
  toJSON: { virtuals: true },
  discriminatorKey: 'role',
  toObject: { virtuals: true },
})
export class User {
  @Prop({ required: true, unique: true, index: true, lowercase: true })
  username: string;

  // "How your name appears to evaluators and in reports" (Youssef Nabil, the YN avatar)
  @Prop({ required: true, trim: true })
  fullName: string;

  // Stored on the server because the in-vehicle unit uses it for voice prompts
  @Prop({ type: String, enum: Language, default: Language.ENGLISH })
  language: Language;

  // Set by "Request deletion"; an admin or a scheduled job then deletes the account and its data
  @Prop({ type: Date, default: null })
  deletionRequestedAt: Date | null;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ required: true, lowercase: true })
  email: string;

  @Prop({ type: SchemaTypes.ObjectId, required: true, default: () => new Types.ObjectId() })
  securityStamp: Types.ObjectId;

  // Optional: drivers and employees are invited with only a name and email, and fill these in later
  @Prop({ type: Number, default: null })
  age: number | null;

  @Prop({ type: String, enum: UserGender, default: null })
  gender: UserGender | null;

  @Prop({ required: true, type: String, enum: UserStatus, default: UserStatus.WAITING_FOR_ACTIVATION })
  status: UserStatus;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization' })
  organization: Types.ObjectId;

  @Prop({ type: String, enum: UserRole, required: true })
  role: UserRole;

  @Prop({ default: true })
  mustChangePassword: boolean;

  // ---------- drivers only, set by staff; checked when a trip is planned ----------
  // Calendar date, YYYY-MM-DD: the last day the license is valid; null = not entered
  @Prop({ type: String, default: null })
  licenseExpiresOn: string | null;

  @Prop({ type: Boolean, default: false })
  hazmatQualified: boolean;

  // Fleets: the vehicle the driver usually drives
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Vehicle', default: null })
  usualVehicle: Types.ObjectId | null;

  // Employees taken out of the organization; kept only for the name on their past reviews
  @Prop({ type: Date, default: null })
  removedAt: Date | null;

  // Granted by the owner, already normalized (implied ones included). Empty for owners, drivers and the admin.
  @Prop({ type: [String], enum: Permission, default: [] })
  permissions: Permission[];
}

export const UserSchema = SchemaFactory.createForClass(User);

// Create a compound index on the email and organization fields to ensure uniqueness
UserSchema.index({ email: 1, organization: 1 }, { unique: true });
