import { z } from 'zod';
import { vehicleDetailFields, vehicleLabelSchema } from './vehicle-fields.schema';

// POST /vehicles. A new vehicle is always active
export const createVehicleSchema = z
  .strictObject({
    label: vehicleLabelSchema,
    ...vehicleDetailFields,
    fleet: z.null().optional().meta({ description: 'The web app sends null for driving schools' }),
  })
  .transform(({ fleet: _fleet, ...vehicle }) => vehicle);
export type CreateVehicleDto = z.infer<typeof createVehicleSchema>;
