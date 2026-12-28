import { objectIdSchema } from '@common/types';
import { z } from 'zod';
import { MAX_BATCHES_PER_TRIP } from './telemetry-batch.dto';

// Socket message telemetry:complete
export const completeTelemetrySchema = z.strictObject({
  tripId: objectIdSchema,
  batchCount: z.number().int().min(0).max(MAX_BATCHES_PER_TRIP).meta({ description: 'How many batches the app made' }),
});
export type CompleteTelemetryDto = z.infer<typeof completeTelemetrySchema>;
