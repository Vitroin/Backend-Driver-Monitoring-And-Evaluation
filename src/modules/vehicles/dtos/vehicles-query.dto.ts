import { VehicleStatus } from '@common/enums';
import { z } from 'zod';

// GET /vehicles
export const vehiclesQuerySchema = z.strictObject({ status: z.enum(VehicleStatus).optional() });
export type VehiclesQueryDto = z.infer<typeof vehiclesQuerySchema>;
