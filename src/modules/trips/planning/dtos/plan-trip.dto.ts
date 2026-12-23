import { z } from 'zod';
import { plannedTripFields } from './planned-trip-fields.schema';

// POST /trips
export const planTripSchema = z.strictObject(plannedTripFields);
export type PlanTripDto = z.infer<typeof planTripSchema>;
