import { EvaluationResult } from '@common/enums';
import { z } from 'zod';

// PATCH /trips/:tripId/decision. Replaces any earlier decision on the trip.
export const decideTripSchema = z.strictObject({
  result: z.enum(EvaluationResult, {
    message: `Result must be ${EvaluationResult.PASS} or ${EvaluationResult.FAIL}`,
  }),
  notes: z.string().trim().max(2000).default('').meta({ description: 'Feedback for the trainee; may be empty' }),
});
export type DecideTripDto = z.infer<typeof decideTripSchema>;

// GET /drivers/:driverId/evaluations
export const evaluationsQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type EvaluationsQueryDto = z.infer<typeof evaluationsQuerySchema>;
