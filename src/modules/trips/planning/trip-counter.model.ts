import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** The last number used for a trip code. One document; $inc on it is atomic, so two trips never share a code. */
@Schema({ collection: 'counters', versionKey: false })
export class TripCounter {
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: Number, default: 0 })
  value: number;
}

export const TripCounterSchema = SchemaFactory.createForClass(TripCounter);
