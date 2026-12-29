import { z } from 'zod';
import { assessmentRequirementsSchema, fleetPolicySchema } from '../fleet-policy';

// PATCH /organizations/me/settings. Without `fleet` or `assessment` the company keeps the ones it has
export const updateSettingsSchema = z.object({
  passThreshold: z.number().int().min(1).max(100),
  speedLimitKmh: z.number().int().min(5).max(120),
  fleet: fleetPolicySchema.nullable().optional(),
  assessment: assessmentRequirementsSchema.nullable().optional(),
});
export type UpdateSettingsDto = z.infer<typeof updateSettingsSchema>;
