import { TripStatus } from '@common/enums';
import { z } from 'zod';

/** What an insurance trip means for the client's progress. */
export enum TripState {
  UNFINISHED = 'unfinished', // recording, uploading or being processed
  VALID = 'valid', // counts toward the trips the insurer asked for
  TOO_SHORT = 'too_short', // under the insurer's minimum distance: shown, but doesn't count
  FAILED = 'failed', // the recording failed: doesn't count
}

export function getTripState({ status, distanceKm }: { status: TripStatus; distanceKm: number | null }, minTripKm: number) {
  if (status === TripStatus.FAILED) return TripState.FAILED;
  if (status !== TripStatus.COMPLETED) return TripState.UNFINISHED;
  return (distanceKm ?? 0) >= minTripKm ? TripState.VALID : TripState.TOO_SHORT;
}

/** How many of a client's insurance trips are in each state. */
export const tripCountsSchema = z.object({
  valid: z.number().int().meta({ description: 'The 4 in "4 of 10"; requiredTrips is the 10', example: 4 }),
  unfinished: z.number().int().meta({ description: 'Still recording or being processed', example: 1 }),
  tooShort: z.number().int().meta({ description: 'Under the minimum distance, so not counted', example: 0 }),
  failed: z.number().int().meta({ description: 'The recording failed, so not counted', example: 0 }),
});
export type TripCountsDto = z.infer<typeof tripCountsSchema>;
