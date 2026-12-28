import { BaseRepository } from '@common/repositories';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { TelemetryBatch } from './telemetry-batch.model';

@Injectable()
export class TelemetryBatchRepository extends BaseRepository<TelemetryBatch> {
  constructor(@InjectModel(TelemetryBatch.name) batchModel: Model<TelemetryBatch>) {
    super(batchModel);
  }

  /** Stores the batch unless the trip already has this sequence; the first copy is kept. */
  async saveOnce({ trip, sequence, samples, detections }: Omit<TelemetryBatch, 'receivedAt'>): Promise<void> {
    await this.model.updateOne({ trip, sequence }, { $setOnInsert: { samples, detections } }, { upsert: true }).exec();
  }

  /** The trip's batches in order, streamed so a long trip is never all in memory. */
  streamBatches(trip: Types.ObjectId): AsyncIterable<Pick<TelemetryBatch, 'samples'>> {
    return this.model
      .find({ trip }, 'samples -_id')
      .sort({ sequence: 1 })
      .lean<Pick<TelemetryBatch, 'samples'>>()
      .cursor();
  }

  /** The sequences stored for this trip, lowest first. */
  async findSequences(trip: Types.ObjectId): Promise<number[]> {
    const batches = await this.model.find({ trip }, 'sequence -_id').sort({ sequence: 1 }).lean().exec();
    return batches.map(({ sequence }) => sequence);
  }
}
