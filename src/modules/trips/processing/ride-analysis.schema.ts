import { IncidentSeverity, IncidentType } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { z } from 'zod';
import type { TelemetrySampleDto } from '../ingestion/dtos';

/** FastAPI's contract for POST /analysis/trip (its app/schemas/analysis.py). Change both together. */
export type RideSample = {
  recorded_at: number;
  speed_kmh: number | null;
  accel_x_ms2: number | null;
  accel_y_ms2: number | null;
  yaw_rate_deg_s: number | null;
  latitude: number | null;
  longitude: number | null;
};
export type RideAnalysisRequest = { trip_id: string; speed_limit_kmh: number | null; samples: RideSample[] };

export const rideAnalysisSchema = z.object({
  trip_id: objectIdSchema,
  parameters_version: z.string(),
  evaluated: z.array(z.enum(IncidentType)),
  not_evaluated: z.array(z.enum(IncidentType)),
  incidents: z.array(
    z.object({
      type: z.enum(IncidentType),
      started_at: z.number().int(),
      duration_ms: z.number().int().min(0),
      severity: z.enum(IncidentSeverity),
      verified: z.boolean(),
      peak: z.number(),
      threshold: z.number(),
      speed_kmh: z.number().nullable(),
      latitude: z.number().nullable(),
      longitude: z.number().nullable(),
    }),
  ),
});
export type RideAnalysis = z.infer<typeof rideAnalysisSchema>;

export const toRideSample = (sample: TelemetrySampleDto): RideSample => ({
  recorded_at: sample.recordedAt,
  speed_kmh: sample.speedKmh,
  accel_x_ms2: sample.accelXMs2,
  accel_y_ms2: sample.accelYMs2,
  yaw_rate_deg_s: sample.yawRateDegS,
  latitude: sample.latitude,
  longitude: sample.longitude,
});
