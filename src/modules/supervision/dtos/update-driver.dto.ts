import { calendarDateSchema } from '@common/types';
import { z } from 'zod';

// PATCH /organizations/me/drivers/:driverId. Only the fields sent are changed; null clears the date
export const updateDriverSchema = z
  .strictObject({
    licenseExpiresOn: calendarDateSchema.nullable().optional(),
    hazmatQualified: z.boolean().optional().meta({ description: 'May drive trips with hazardous goods' }),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), { message: 'Send at least one field' });
export type UpdateDriverDto = z.infer<typeof updateDriverSchema>;
