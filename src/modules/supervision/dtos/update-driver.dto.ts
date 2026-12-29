import { UserStatus } from '@common/enums';
import { fullNameSchema, objectIdSchema } from '@common/types';
import { z } from 'zod';
import { fleetDriverSchema } from './fleet-driver.schema';

// PATCH /organizations/me/drivers/:driverId. Only the fields sent are changed
export const updateDriverSchema = z
  .strictObject({
    name: fullNameSchema.optional(),
    instructorId: objectIdSchema
      .nullable()
      .optional()
      .meta({ description: 'Driving schools only; null = no instructor' }),
    vehicleId: objectIdSchema.nullable().optional().meta({ description: 'Fleets only; null = no usual vehicle' }),
    status: z.enum([UserStatus.ACTIVE, UserStatus.INACTIVE]).optional(),
    fleet: fleetDriverSchema.optional().meta({ description: 'Fleets only' }),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), { message: 'Send at least one field' });
export type UpdateDriverDto = z.infer<typeof updateDriverSchema>;
