import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { TRIP_PROCESSING_QUEUE, type ProcessTripJob } from './trip-processing.constant';
import { TripProcessingService } from './trip-processing.service';

@Processor(TRIP_PROCESSING_QUEUE)
export class TripProcessingProcessor extends WorkerHost {
  private readonly logger = new Logger(TripProcessingProcessor.name);

  constructor(private readonly tripProcessingService: TripProcessingService) {
    super();
  }

  async process({ data: { tripId } }: Job<ProcessTripJob>): Promise<void> {
    await this.tripProcessingService.process(tripId);
    this.logger.log(`Trip ${tripId} measured`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<ProcessTripJob> | undefined, error: Error): void {
    this.logger.error(`Processing trip ${job?.data.tripId} failed (try ${job?.attemptsMade})`, error.stack);
  }
}
