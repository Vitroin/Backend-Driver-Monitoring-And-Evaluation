import { VehicleStatus } from '@common/enums';
import { z } from 'zod';
import { vehicleDetailFields, vehicleLabelSchema } from './vehicle-fields.schema';

// PATCH /vehicles/:vehicleId. Only the fields sent are changed; null clears one
export const updateVehicleSchema = z
  .strictObject({
    label: vehicleLabelSchema.optional(),
    ...vehicleDetailFields,
    status: z.enum(VehicleStatus).optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), { message: 'Send at least one field' });
export type UpdateVehicleDto = z.infer<typeof updateVehicleSchema>;
