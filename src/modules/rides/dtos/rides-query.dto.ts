import { z } from 'zod';

export const ridesQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type RidesQueryDto = z.infer<typeof ridesQuerySchema>;
