import type { JobsOptions } from 'bullmq';

export const TRIP_PROCESSING_QUEUE = 'trip-processing';
export const PROCESS_TRIP_JOB = 'process-trip';

export type ProcessTripJob = { tripId: string };

export const TRIP_PROCESSING_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5000 }, // wait 5s, 10s, 20s, then 40s
  removeOnComplete: true,
  removeOnFail: { age: 24 * 60 * 60 }, // keep failed jobs for 1 day so you can debug them
};
