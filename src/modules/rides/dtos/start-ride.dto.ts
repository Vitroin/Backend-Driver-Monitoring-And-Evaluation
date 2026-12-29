import { z } from 'zod';

export const startRideSchema = z.strictObject({
  speedLimitKmh: z.number().int().min(20).max(140).meta({ description: 'Driving faster is speeding', example: 60 }),
});
export type StartRideDto = z.infer<typeof startRideSchema>;
