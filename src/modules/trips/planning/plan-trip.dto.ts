import { AlertMode } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { z } from 'zod';
import { declarationSchema } from '../fleet-trips/declaration';

// POST /trips
export const planTripSchema = z.strictObject({
  driverId: objectIdSchema.meta({ description: 'A driver you can see' }),
  vehicleId: objectIdSchema.meta({ description: 'An active vehicle of your organization' }),
  settings: z
    .strictObject({ alertMode: z.enum(AlertMode).default(AlertMode.STANDARD) })
    .default({ alertMode: AlertMode.STANDARD }),
  declaration: declarationSchema.nullable().default(null).meta({ description: 'Fleets only: the job' }),
});
export type PlanTripDto = z.infer<typeof planTripSchema>;

// POST /trips/declare
export const declareTripSchema = z.strictObject({ vehicleId: objectIdSchema, declaration: declarationSchema });
export type DeclareTripDto = z.infer<typeof declareTripSchema>;

// PATCH /trips/:tripId/declaration
export const updateDeclarationSchema = z.strictObject({ declaration: declarationSchema });
export type UpdateDeclarationDto = z.infer<typeof updateDeclarationSchema>;
