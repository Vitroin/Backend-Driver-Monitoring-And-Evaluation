import { calendarDateSchema, objectIdSchema } from '@common/types';
import { z } from 'zod';

const MAX_MANAGERS = 20;

/** What only fleets record about a driver. It is sent whole. */
export const fleetDriverSchema = z.strictObject({
  licenseExpiresOn: calendarDateSchema.nullable(),
  hazmatQualified: z.boolean().meta({ description: 'May drive trips with hazardous goods' }),
  managerIds: z
    .array(objectIdSchema)
    .max(MAX_MANAGERS)
    .transform((ids) => [...new Set(ids)]),
});
export type FleetDriverDto = z.infer<typeof fleetDriverSchema>;
