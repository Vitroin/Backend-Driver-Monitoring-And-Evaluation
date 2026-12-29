import { emailSchema, fullNameSchema, objectIdSchema } from '@common/types';
import { z } from 'zod';
import { fleetDriverSchema } from './fleet-driver.schema';

// POST /organizations/me/drivers
export const registerDriverSchema = z.strictObject({
  name: fullNameSchema,
  email: emailSchema,
  instructorId: objectIdSchema
    .nullable()
    .default(null)
    .meta({ description: "Driving schools only: the trainee's instructor. null = assign one later" }),
  vehicleId: objectIdSchema
    .nullable()
    .default(null)
    .meta({ description: 'Fleets only: the vehicle they usually drive' }),
  fleet: fleetDriverSchema.nullable().default(null).meta({ description: 'Fleets only' }),
});
export type RegisterDriverDto = z.infer<typeof registerDriverSchema>;
