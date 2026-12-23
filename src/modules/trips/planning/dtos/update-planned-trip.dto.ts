import { z } from 'zod';
import { plannedTripFields } from './planned-trip-fields.schema';

// PATCH /trips/:tripId. Only the fields sent are changed
export const updatePlannedTripSchema = z
  .strictObject(plannedTripFields)
  .partial()
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), { message: 'Send at least one field' });
export type UpdatePlannedTripDto = z.infer<typeof updatePlannedTripSchema>;
