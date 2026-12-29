import type { JobsOptions } from 'bullmq';

export const TRIP_PROCESSING_QUEUE = 'trip-processing';
export const PROCESS_TRIP_JOB = 'process-trip';

export type ProcessTripJob = { tripId: string };

export const TRIP_PROCESSING_JOB_OPTIONS: JobsOptions = {
  attempts: 10,
  backoff: { type: 'exponential', delay: 5000 }, // 5s, 10s, 20s, … about 40 minutes in all, if FastAPI is down
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60 }, // keep failed jobs for 1 day so you can debug them
};
