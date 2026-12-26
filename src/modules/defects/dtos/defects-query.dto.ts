import { objectIdSchema } from '@common/types';
import { z } from 'zod';

// GET /defects
export const defectsQuerySchema = z.strictObject({
  open: z.enum(['true', 'false']).optional().meta({ description: 'true = waiting for a manager' }),
  vehicleId: objectIdSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type DefectsQueryDto = z.infer<typeof defectsQuerySchema>;
