import { objectIdSchema } from '@common/types';
import { z } from 'zod';
import { TripState } from '../progress/trip-state';

export const myInsuranceTripSchema = z.object({
  _id: objectIdSchema,
  code: z.string().meta({ example: 'T-10042' }),
  state: z.enum(TripState).meta({ description: 'Only valid trips count toward requiredTrips' }),
  startedAt: z.iso.datetime(),
  distanceKm: z.number().nullable().meta({ description: 'null until the trip is processed', example: 12.4 }),
  durationSeconds: z.number().nullable().meta({ example: 1260 }),
  score: z.number().nullable().meta({ example: 87.5 }),
});
export type MyInsuranceTripDto = z.infer<typeof myInsuranceTripSchema>;
