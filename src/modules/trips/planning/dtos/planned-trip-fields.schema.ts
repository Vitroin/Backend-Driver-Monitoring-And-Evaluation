import { objectIdSchema } from '@common/types';
import { z } from 'zod';

const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

// Shared by plan and update
export const plannedTripFields = {
  driverId: objectIdSchema.meta({ description: 'A driver you can see', example: '665f1c2e8b3e4a1d2c9f0a13' }),
  vehicleId: objectIdSchema.meta({ description: 'An active vehicle of your organization', example: '6ad24e609609bf3649c97cdf' }),
  startedAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    // A few minutes are allowed for "now", since clocks differ
    .refine((date) => date.getTime() > Date.now() - CLOCK_TOLERANCE_MS, { message: 'Must not be in the past' })
    .meta({ description: 'When the trip is planned to start', example: '2027-01-10T08:00:00.000Z' }),
  cargo: z
    .strictObject({
      description: z.string().trim().min(1).max(200).nullable().default(null).meta({ example: 'Cleaning supplies' }),
      weightKg: z.number().min(0).max(100_000).nullable().default(null).meta({ example: 800 }),
      hazardous: z.boolean().default(false),
    })
    .nullable()
    .optional()
    .meta({ description: 'null = no cargo. On an update it replaces the whole cargo' }),
};
