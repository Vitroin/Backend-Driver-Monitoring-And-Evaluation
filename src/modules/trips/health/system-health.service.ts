import { TripStatus } from '@common/enums';
import { FastApiService } from '@modules/fast-api/fast-api.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Queue } from 'bullmq';
import { Connection } from 'mongoose';
import { TRIP_PROCESSING_QUEUE, type ProcessTripJob } from '../processing/trip-processing.constant';
import { TripRecordingRepository } from '../recording/trip-recording.repository';

const TIMEOUT_MS = 3000;

export interface SystemHealthDto {
  services: { name: string; state: 'UP' | 'DOWN'; latencyMs: number }[];
  uploadQueue: number;
  processingFailures: { tripId: string; reason: string; failedAt: string }[];
  checkedAt: string;
}

/** What the platform needs to work, for administrators. No driver data. */
@Injectable()
export class SystemHealthService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectQueue(TRIP_PROCESSING_QUEUE) private readonly queue: Queue<ProcessTripJob>,
    private readonly fastApiService: FastApiService,
    private readonly tripRecordingRepository: TripRecordingRepository,
  ) {}

  /** Answers even when a service is down: that is when it's needed. */
  async check(): Promise<SystemHealthDto> {
    const [mongo, redis, ai, uploading, failed] = await Promise.all([
      this.measure('MongoDB', () => this.connection.db!.admin().ping()),
      this.measure('Redis', () => this.queue.getJobCounts()),
      this.measure('AI service', () => this.fastApiService.FastApiHealthCheck()),
      inTime(this.tripRecordingRepository.count({ status: TripStatus.UPLOADING })).catch(() => 0),
      inTime(this.queue.getFailed()).catch(() => []),
    ]);
    return {
      services: [mongo, redis, ai],
      uploadQueue: uploading,
      processingFailures: failed.map(({ data, finishedOn, timestamp }) => ({
        tripId: data.tripId,
        reason: 'failures.unknown',
        failedAt: new Date(finishedOn ?? timestamp).toISOString(),
      })),
      checkedAt: new Date().toISOString(),
    };
  }

  private async measure(name: string, ping: () => Promise<unknown>): Promise<SystemHealthDto['services'][number]> {
    const start = performance.now();
    const state = await inTime(ping()).then(
      () => 'UP' as const,
      () => 'DOWN' as const,
    );
    return { name, state, latencyMs: Math.round(performance.now() - start) };
  }
}

/** Without Redis, BullMQ waits for it instead of failing. */
function inTime<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
