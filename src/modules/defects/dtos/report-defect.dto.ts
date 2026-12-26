import { DefectArea } from '@common/enums';
import { z } from 'zod';

// POST /trips/:tripId/defects
export const reportDefectSchema = z.strictObject({
  area: z.enum(DefectArea),
  note: z.string().trim().min(3).max(1000).meta({ example: 'The brakes squeal and need a long distance to stop' }),
});
export type ReportDefectDto = z.infer<typeof reportDefectSchema>;
