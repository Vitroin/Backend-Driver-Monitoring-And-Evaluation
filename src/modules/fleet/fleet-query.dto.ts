import { z } from 'zod';

// Every /fleet route
export const fleetQuerySchema = z.strictObject({
  days: z.coerce.number().int().min(1).max(365).default(30).meta({ description: 'How many days back to look' }),
});
export type FleetQueryDto = z.infer<typeof fleetQuerySchema>;
