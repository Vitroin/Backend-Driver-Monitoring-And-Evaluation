import { IncidentSeverity, IncidentType, TripRisk, TripStatus } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { z } from 'zod';

export const rideSchema = z.object({
  _id: objectIdSchema.meta({ example: '9f3175354c863c635b87ad30' }),
  code: z.string().meta({ example: 'T-10001' }),
  status: z.enum(TripStatus),
  startedAt: z.iso.datetime(),
  speedLimitKmh: z.number().meta({ example: 60 }),
  durationSeconds: z.number().nullable(),
  distanceKm: z.number().nullable(),
  averageSpeedKmh: z.number().nullable(),
  topSpeedKmh: z.number().nullable(),
  incidentsCount: z.number().int().nullable().meta({ description: 'The ones that cost points' }),
  score: z.number().nullable().meta({ description: 'null until completed, or when too little was measured to judge' }),
  risk: z.enum(TripRisk).nullable(),
});
export type RideDto = z.infer<typeof rideSchema>;

export const rideIncidentSchema = z.object({
  _id: objectIdSchema,
  type: z.enum(IncidentType),
  severity: z.enum(IncidentSeverity),
  occurredAt: z.iso.datetime(),
  durationMs: z.number().int(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
  speedKmh: z.number().nullable(),
  verified: z.boolean().meta({ description: 'false: a second measurement did not agree, so it costs nothing' }),
  peak: z.number().nullable().meta({ description: 'm/s², or km/h for speeding' }),
  threshold: z.number().nullable().meta({ description: 'Same unit as peak' }),
  penalty: z
    .object({
      risk: z.number(),
      frequency: z.number(),
      duration: z.number(),
      severity: z.number(),
      correlation: z.number(),
    })
    .nullable()
    .meta({ description: 'Multiplied together they give pointsDeducted (SRS §8.2)' }),
  pointsDeducted: z.number(),
});

export const rideDetailSchema = rideSchema.extend({
  incidents: z.array(rideIncidentSchema).meta({ description: 'Oldest first' }),
  route: z.array(
    z.object({
      latitude: z.number(),
      longitude: z.number(),
      offsetSeconds: z.number(),
      speedKmh: z.number().nullable(),
    }),
  ),
  notEvaluated: z.array(z.enum(IncidentType)).meta({ description: 'Not measured. Never means there were none' }),
});
export type RideDetailDto = z.infer<typeof rideDetailSchema>;

export const ridesPageSchema = z.object({
  rides: z.array(rideSchema),
  pagination: z.object({ page: z.number(), limit: z.number(), total: z.number(), totalPages: z.number() }),
});
export type RidesPageDto = z.infer<typeof ridesPageSchema>;
