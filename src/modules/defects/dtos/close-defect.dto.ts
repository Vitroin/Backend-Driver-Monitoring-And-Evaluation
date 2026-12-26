import { DefectOutcome } from '@common/enums';
import { z } from 'zod';

// PATCH /defects/:defectId
export const closeDefectSchema = z.strictObject({
  outcome: z.enum(DefectOutcome).meta({ description: 'sent_to_maintenance also changes the vehicle to maintenance' }),
  reply: z.string().trim().min(1).max(1000).nullable().default(null).meta({ description: 'Shown to the driver' }),
});
export type CloseDefectDto = z.infer<typeof closeDefectSchema>;
