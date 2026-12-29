import { DefectArea, DefectOutcome } from '@common/enums';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';

/** A problem with a fleet vehicle. Open until a manager closes its exception. */
@Schema({ timestamps: true })
export class Defect {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Vehicle', required: true })
  vehicle: Types.ObjectId;

  // Who reported it: usually a driver, sometimes staff
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  driver: Types.ObjectId;

  @Prop({ type: String, enum: DefectArea, required: true })
  area: DefectArea;

  @Prop({ type: String, default: '' })
  note: string;

  // null = still open
  @Prop({ type: String, enum: DefectOutcome, default: null })
  outcome: DefectOutcome | null;

  // The manager's answer to the driver
  @Prop({ type: String, default: null })
  reply: string | null;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null })
  closedBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  closedAt: Date | null;

  createdAt: Date;
}

export const DefectSchema = SchemaFactory.createForClass(Defect);

// An organization's reports, newest first
DefectSchema.index({ organization: 1, createdAt: -1 });
