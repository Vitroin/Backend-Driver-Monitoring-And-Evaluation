import { TripStatus } from '@common/enums';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Queue } from 'bullmq';
import { TripRecordingRepository } from '../recording/trip-recording.repository';
import {
  PROCESS_TRIP_JOB,
  TRIP_PROCESSING_JOB_OPTIONS,
  TRIP_PROCESSING_QUEUE,
  type ProcessTripJob,
} from './trip-processing.constant';

/** Puts uploaded trips in line for TripProcessingProcessor. */
@Injectable()
export class TripProcessingQueue implements OnApplicationBootstrap {
  private readonly logger = new Logger(TripProcessingQueue.name);

  constructor(
    @InjectQueue(TRIP_PROCESSING_QUEUE) private readonly queue: Queue<ProcessTripJob>,
    private readonly tripRecordingRepository: TripRecordingRepository,
  ) {}

  /** Safe to call twice: the trip's id is the job's id, and BullMQ ignores a job it already has. */
  async add(tripId: string): Promise<void> {
    await this.queue.add(PROCESS_TRIP_JOB, { tripId }, { ...TRIP_PROCESSING_JOB_OPTIONS, jobId: tripId });
  }

  /** In the background: without Redis this would wait, and the API must start anyway. */
  onApplicationBootstrap(): void {
    void this.addWaiting();
  }

  /** Queues the trips that were left without a job, e.g. because Redis was down or lost its data. */
  async addWaiting(): Promise<void> {
    try {
      const waiting = await this.tripRecordingRepository.find(
        { status: TripStatus.PROCESSING, durationSeconds: null },
        '_id',
      );
      for (const { id } of waiting) await this.add(id);
      if (waiting.length) this.logger.log(`Queued ${waiting.length} trip(s) that were waiting to be processed`);
    } catch (error) {
      // The API works without it, and the next start tries again
      this.logger.error('Could not queue the waiting trips', error);
    }
  }
}
