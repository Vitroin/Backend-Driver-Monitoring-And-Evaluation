import { objectIdSchema } from '@common/types';
import { z } from 'zod';

// DELETE /supervisions/:driverId
export const unassignSupervisionParamSchema = z.strictObject({ driverId: objectIdSchema });
export type UnassignSupervisionParam = z.infer<typeof unassignSupervisionParamSchema>;

// ?supervisorId=… removes only that supervisor's assignment (fleets, where a driver can have several);
// without it every assignment of the driver is removed (a trainee's one instructor, in a driving school)
export const unassignSupervisionQuerySchema = z.strictObject({ supervisorId: objectIdSchema.optional() });
export type UnassignSupervisionQuery = z.infer<typeof unassignSupervisionQuerySchema>;
