import { z } from 'zod';
import { vehicleDetailFields, vehicleLabelSchema } from './vehicle-fields.schema';

// POST /vehicles. A new vehicle is always active
export const createVehicleSchema = z.strictObject({ label: vehicleLabelSchema, ...vehicleDetailFields });
export type CreateVehicleDto = z.infer<typeof createVehicleSchema>;
