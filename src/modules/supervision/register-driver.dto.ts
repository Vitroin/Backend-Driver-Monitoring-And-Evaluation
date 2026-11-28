import { emailSchema, fullNameSchema, objectIdSchema } from '@common/types';
import { z } from 'zod';

// POST /organizations/me/drivers. z.object, not strictObject: the frontend also sends vehicleId and fleet
// (fleets only), which aren't handled yet and are ignored for now.
export const registerDriverSchema = z.object({
  name: fullNameSchema,
  email: emailSchema,
  // Driving schools: the trainee's instructor. null = assign one later
  instructorId: objectIdSchema.nullable().default(null),
});

export type RegisterDriverDto = z.infer<typeof registerDriverSchema>;
