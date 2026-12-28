import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import type { DriverStateDetectionDto, TelemetrySampleDto } from './dtos';

/*
 * A few seconds of readings from the car, as the driver's phone sent them. Raw input for trip processing.
 * One document per batch instead of one per sample: an hour at 10 Hz is 36,000 samples but only 720 batches.
 */
@Schema({ versionKey: false, timestamps: { createdAt: 'receivedAt', updatedAt: false } })
export class TelemetryBatch {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Trip', required: true })
  trip: Types.ObjectId;

  // 0, 1, 2, … within the trip, so gaps can be found
  @Prop({ type: Number, required: true, min: 0 })
  sequence: number;

  // Checked by telemetryBatchSchema before they get here
  @Prop({ type: [SchemaTypes.Mixed], default: [] })
  samples: TelemetrySampleDto[];

  @Prop({ type: [SchemaTypes.Mixed], default: [] })
  detections: DriverStateDetectionDto[];

  receivedAt: Date;
}

export const TelemetryBatchSchema = SchemaFactory.createForClass(TelemetryBatch);

// A trip's batches in order. Unique, so a batch the phone sends again is stored once.
TelemetryBatchSchema.index({ trip: 1, sequence: 1 }, { unique: true });
