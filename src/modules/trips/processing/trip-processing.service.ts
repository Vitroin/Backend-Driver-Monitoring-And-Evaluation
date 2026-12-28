import { TripStatus } from '@common/enums';
import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { TelemetryBatchRepository } from '../ingestion/telemetry-batch.repository';
import { TripRecordingRepository } from '../recording/trip-recording.repository';
import { TripMeasurer } from './trip-measurements';

/**
 * What happens to a trip once all its readings arrived. So far: its measurements. Detecting incidents and the score
 * are not built yet, so the trip stays PROCESSING afterwards.
 */
@Injectable()
export class TripProcessingService {
  constructor(
    private readonly batchRepository: TelemetryBatchRepository,
    private readonly tripRecordingRepository: TripRecordingRepository,
  ) {}

  /** Gives the same result when it runs again, which happens after a crash or a failed try. */
  async process(tripId: string): Promise<void> {
    const trip = new Types.ObjectId(tripId);
    const measurer = new TripMeasurer();
    for await (const { samples } of this.batchRepository.streamBatches(trip)) {
      for (const sample of samples) measurer.add(sample);
    }
    await this.tripRecordingRepository.updateOne(
      { _id: trip, status: TripStatus.PROCESSING },
      { $set: measurer.result() },
    );
  }
}
