import { objectIdSchema } from '@common/types';
import { z } from 'zod';
import { ExceptionKind, ExceptionOutcome } from './exception.model';

// GET /fleet/exceptions
export const exceptionsQuerySchema = z.strictObject({
  state: z.enum(['OPEN', 'CLOSED']).default('OPEN'),
  scope: z.enum(['MINE', 'ALL']).default('MINE').meta({ description: 'MINE = the ones that go to you' }),
  kind: z.union([z.enum(ExceptionKind), z.literal('UNDECLARED_DRIVE')]).optional(),
  tripId: objectIdSchema.optional(),
});
export type ExceptionsQueryDto = z.infer<typeof exceptionsQuerySchema>;

// PATCH /fleet/exceptions/:id
export const closeExceptionSchema = z.strictObject({
  outcome: z.enum(ExceptionOutcome),
  note: z.string().trim().max(500).nullable().default(null),
});
export type CloseExceptionDto = z.infer<typeof closeExceptionSchema>;

// POST /vehicles/:id/defects
export const reportDefectSchema = z.strictObject({
  area: z.enum(['BRAKES', 'TYRES', 'LIGHTS', 'STEERING', 'OTHER']),
  note: z.string().trim().max(300).nullable().default(null),
});
export type ReportDefectDto = z.infer<typeof reportDefectSchema>;
