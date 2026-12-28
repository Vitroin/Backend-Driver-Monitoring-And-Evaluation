import { objectIdSchema } from '@common/types';
import type { TripSummary } from '@modules/trips/recording/trip-recording.repository';
import { z } from 'zod';
import { getTripState, TripState } from './trip-state';

/** One insurance trip in a list. The client and the insurer see the same. */
export const insuranceTripSchema = z.object({
  _id: objectIdSchema,
  code: z.string().meta({ example: 'T-10042' }),
  state: z.enum(TripState).meta({ description: 'Only valid trips count toward requiredTrips' }),
  startedAt: z.iso.datetime(),
  distanceKm: z.number().nullable().meta({ description: 'null until the trip is processed', example: 12.4 }),
  durationSeconds: z.number().nullable().meta({ example: 1260 }),
  score: z.number().nullable().meta({ example: 87.5 }),
});
export type InsuranceTripDto = z.infer<typeof insuranceTripSchema>;

export function toInsuranceTrip(trip: TripSummary, minTripKm: number): InsuranceTripDto {
  const { _id, code, startedAt, distanceKm, durationSeconds, score } = trip;
  return {
    _id: _id.toString(),
    code,
    state: getTripState(trip, minTripKm),
    startedAt: startedAt.toISOString(),
    distanceKm,
    durationSeconds,
    score,
  };
}
