import { TripStatus } from '@common/enums';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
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

  /**
   * Queues the trips that have no job (Redis was down or lost its data) or whose job used up its tries (FastAPI was
   * down for longer). Without this they would stay PROCESSING forever.
   */
  @Cron(CronExpression.EVERY_10_MINUTES, { name: 'queue-waiting-trips' })
  async addWaiting(): Promise<void> {
    try {
      const waiting = await this.tripRecordingRepository.find(
        { status: TripStatus.PROCESSING, durationSeconds: null },
        '_id',
      );
      let queued = 0;
      for (const { id } of waiting) {
        const job = await this.queue.getJob(id as string);
        if (job && !(await job.isFailed())) continue; // still being tried
        await job?.remove(); // BullMQ ignores a new job while the failed one has its id
        await this.add(id as string);
        queued++;
      }
      if (queued) this.logger.log(`Queued ${queued} trip(s) that were waiting to be processed`);
    } catch (error) {
      // The API works without it, and the next run tries again
      this.logger.error('Could not queue the waiting trips', error);
    }
  }
}
