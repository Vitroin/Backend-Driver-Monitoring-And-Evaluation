import { EvaluationResult, TripStatus } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { z } from 'zod';
import { paginationSchema } from '../response';

export const tripDecisionSchema = z.object({
  result: z.enum(EvaluationResult),
  notes: z.string().meta({ example: 'Smooth braking; check mirrors before lane changes.' }),
  evaluator: z
    .object({
      _id: objectIdSchema.meta({ example: '6ad24e609609bf3649c97cdf' }),
      name: z.string().nullable().meta({ example: 'Mona Hassan' }),
    })
    .nullable()
    .meta({ description: 'null if the evaluator account no longer exists' }),
  decidedAt: z.iso.datetime().meta({ example: '2026-12-22T09:30:00.000Z' }),
});
export type TripDecisionDto = z.infer<typeof tripDecisionSchema>;

// One trip's score against the school's pass threshold, plus the evaluator's decision if there is one
export const tripEvaluationSchema = z.object({
  tripId: objectIdSchema.meta({ example: '9f3175354c863c635b87ad30' }),
  code: z.string().meta({ example: 'T-24013' }),
  status: z.enum(TripStatus),
  startedAt: z.iso.datetime().meta({ example: '2026-10-08T12:18:00.000Z' }),
  score: z.number().nullable().meta({ description: 'null until the trip is processed', example: 82.5 }),
  passThreshold: z.number().meta({ description: "The organization's current pass threshold", example: 75 }),
  meetsStandard: z
    .boolean()
    .nullable()
    .meta({ description: 'score >= passThreshold; null while the trip has no score. A suggestion, not the decision' }),
  decision: tripDecisionSchema.nullable().meta({ description: 'null until an evaluator decides' }),
});
export type TripEvaluationDto = z.infer<typeof tripEvaluationSchema>;

export const evaluationSummarySchema = z.object({
  evaluated: z.number().int().meta({ example: 6 }),
  passed: z.number().int().meta({ example: 4 }),
  failed: z.number().int().meta({ example: 2 }),
  passRate: z.number().nullable().meta({ description: 'Percent of evaluated trips passed; null if none', example: 66.7 }),
});
export type EvaluationSummaryDto = z.infer<typeof evaluationSummarySchema>;

export const driverEvaluationsSchema = z.object({
  summary: evaluationSummarySchema,
  evaluations: z.array(tripEvaluationSchema).meta({ description: 'Evaluated trips, newest decision first' }),
  pagination: paginationSchema,
});
export type DriverEvaluationsDto = z.infer<typeof driverEvaluationsSchema>;
