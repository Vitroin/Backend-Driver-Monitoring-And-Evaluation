import { TripStatus } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { z } from 'zod';

export const plannedTripSchema = z.object({
  _id: objectIdSchema.meta({ example: '9f3175354c863c635b87ad30' }),
  code: z.string().meta({ example: 'T-10001' }),
  status: z.enum(TripStatus),
  startedAt: z.iso.datetime().meta({ description: 'Planned start', example: '2027-01-10T08:00:00.000Z' }),
  driver: z
    .object({ _id: objectIdSchema.meta({ example: '665f1c2e8b3e4a1d2c9f0a13' }), name: z.string().meta({ example: 'Youssef Nabil' }) })
    .nullable(),
  vehicleId: objectIdSchema.nullable().meta({ example: '6ad24e609609bf3649c97cdf' }),
  vehicle: z.string().meta({ description: "The vehicle's label when the trip was planned", example: 'Van 3' }),
  cargo: z
    .object({ description: z.string().nullable(), weightKg: z.number().nullable(), hazardous: z.boolean() })
    .nullable()
    .meta({ example: { description: 'Cleaning supplies', weightKg: 800, hazardous: false } }),
  speedLimitKmh: z.number().nullable().meta({ description: "The vehicle's limit, or the organization's", example: 80 }),
});
export type PlannedTripDto = z.infer<typeof plannedTripSchema>;
