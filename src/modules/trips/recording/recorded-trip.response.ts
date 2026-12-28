import { TripStatus } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { z } from 'zod';

export const recordedTripSchema = z.object({
  _id: objectIdSchema.meta({ example: '9f3175354c863c635b87ad30' }),
  code: z.string().meta({ example: 'T-10001' }),
  status: z.enum(TripStatus),
  startedAt: z.iso.datetime(),
  vehicle: z.string().meta({ example: 'Van 3' }),
  speedLimitKmh: z.number().nullable().meta({ example: 40 }),
});
export type RecordedTripDto = z.infer<typeof recordedTripSchema>;
