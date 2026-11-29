import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Supervision {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Organization', required: true })
  organization: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  supervisor: Types.ObjectId; // instructor / fleet analyst / insurance analyst

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  driver: Types.ObjectId;

  // true in driving schools: the driver has exactly one instructor
  @Prop({ type: Boolean, default: false })
  exclusive: boolean;
}

export const SupervisionSchema = SchemaFactory.createForClass(Supervision);

SupervisionSchema.index(
  { driver: 1 },
  {
    name: 'driver_exclusive_unique', // not the auto name driver_1, which the old non-unique index already uses
    unique: true,
    partialFilterExpression: { exclusive: true },
  },
);
SupervisionSchema.index({ supervisor: 1, driver: 1 }, { unique: true });
