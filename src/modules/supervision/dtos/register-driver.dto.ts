import { emailSchema, fullNameSchema, objectIdSchema } from '@common/types';
import { z } from 'zod';

const MAX_MANAGERS = 20;

// POST /organizations/me/drivers
export const registerDriverSchema = z.strictObject({
  name: fullNameSchema,
  email: emailSchema,
  instructorId: objectIdSchema
    .nullable()
    .default(null)
    .meta({ description: "Driving schools only: the trainee's instructor. null = assign one later" }),
  managerIds: z
    .array(objectIdSchema)
    .max(MAX_MANAGERS)
    .default([])
    .transform((ids) => [...new Set(ids)])
    .meta({ description: "Fleets only: the driver's managers. Empty = assign them later" }),
});

export type RegisterDriverDto = z.infer<typeof registerDriverSchema>;
