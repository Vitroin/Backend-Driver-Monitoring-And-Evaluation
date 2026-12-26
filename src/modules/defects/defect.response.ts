import { DefectArea, DefectOutcome } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { paginationSchema } from '@modules/trips/response';
import { z } from 'zod';

export const defectSchema = z.object({
  _id: objectIdSchema.meta({ example: '6ad24e609609bf3649c97cdf' }),
  vehicle: z.object({ _id: objectIdSchema, label: z.string().meta({ example: 'Van 3' }) }).nullable(),
  driver: z.object({ _id: objectIdSchema, name: z.string().meta({ example: 'Youssef Nabil' }) }).nullable(),
  area: z.enum(DefectArea),
  note: z.string(),
  outcome: z.enum(DefectOutcome).nullable().meta({ description: 'null = still open' }),
  reply: z.string().nullable(),
  createdAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
});
export type DefectDto = z.infer<typeof defectSchema>;

export const defectsPageSchema = z.object({ defects: z.array(defectSchema), pagination: paginationSchema });
export type DefectsPageDto = z.infer<typeof defectsPageSchema>;
