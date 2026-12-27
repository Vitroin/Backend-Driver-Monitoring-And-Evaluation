import { objectIdSchema } from '@common/types';
import { z } from 'zod';
import { ConsentStatus } from './consent.model';

export const consentSchema = z.object({
  _id: objectIdSchema,
  organization: z.object({ _id: objectIdSchema, name: z.string().meta({ example: 'Nile Insurance' }) }).nullable(),
  status: z.enum(ConsentStatus),
  requestedAt: z.iso.datetime(),
  acceptedAt: z.iso.datetime().nullable(),
  endedAt: z.iso.datetime().nullable().meta({ description: 'When the driver refused or cancelled' }),
});
export type ConsentDto = z.infer<typeof consentSchema>;
