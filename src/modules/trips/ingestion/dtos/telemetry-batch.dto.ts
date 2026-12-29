import { IncidentType } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { z } from 'zod';

/** About 10 seconds at the 10 samples per second the car sends; the app sends smaller batches. */
export const MAX_SAMPLES_PER_BATCH = 100;
export const MAX_DETECTIONS_PER_BATCH = 50;
/** More than 24 hours of 5-second batches. */
export const MAX_BATCHES_PER_TRIP = 20_000;

/** What the camera unit detects in the car. Driving actions are detected later, from the samples. */
export const DRIVER_STATE_TYPES = [
  IncidentType.DISTRACTION,
  IncidentType.PHONE_USAGE,
  IncidentType.DROWSINESS,
  IncidentType.EYE_CLOSURE,
] as const;

const epochMs = z.number().int().positive().max(8_640_000_000_000_000);
// null = the sensor gave no reading. Every field must be sent, so a missing sensor is never mistaken for 0
const reading = (min: number, max: number) => z.number().min(min).max(max).nullable();

// From an independent driver's phone, accelXMs2 and accelYMs2 are level with the ground but point in any direction:
// the phone doesn't know how it lies in the car, so the analysis works out which way is forward.
const telemetrySampleSchema = z
  .strictObject({
    recordedAt: epochMs.meta({ description: 'Milliseconds since 1970, UTC' }),
    latitude: reading(-90, 90),
    longitude: reading(-180, 180),
    headingDeg: reading(0, 360),
    speedKmh: reading(0, 400),
    accelXMs2: reading(-200, 200).meta({ description: 'Forward; negative while braking' }),
    accelYMs2: reading(-200, 200).meta({ description: 'Sideways' }),
    accelZMs2: reading(-200, 200).meta({ description: 'Up' }),
    yawRateDegS: reading(-2000, 2000),
    steeringDeg: reading(-1080, 1080),
    wheelRpm: reading(0, 65_535),
    brakeOn: z.boolean().nullable(),
    headwayM: reading(0, 1000).meta({ description: 'Distance to the object ahead' }),
  })
  .refine(({ latitude, longitude }) => (latitude === null) === (longitude === null), {
    message: 'Send latitude and longitude together',
    path: ['longitude'],
  });
export type TelemetrySampleDto = z.infer<typeof telemetrySampleSchema>;

const driverStateDetectionSchema = z.strictObject({
  type: z.enum(DRIVER_STATE_TYPES),
  startedAt: epochMs,
  durationMs: z.number().int().min(0).max(3_600_000),
  confidence: reading(0, 1),
});
export type DriverStateDetectionDto = z.infer<typeof driverStateDetectionSchema>;

// Socket message telemetry:batch
export const telemetryBatchSchema = z.strictObject({
  tripId: objectIdSchema,
  sequence: z
    .number()
    .int()
    .min(0)
    .max(MAX_BATCHES_PER_TRIP - 1)
    .meta({ description: '0, 1, 2, … within the trip' }),
  samples: z.array(telemetrySampleSchema).max(MAX_SAMPLES_PER_BATCH),
  detections: z.array(driverStateDetectionSchema).max(MAX_DETECTIONS_PER_BATCH),
});
export type TelemetryBatchDto = z.infer<typeof telemetryBatchSchema>;
