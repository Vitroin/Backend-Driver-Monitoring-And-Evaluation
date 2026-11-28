import z from "zod";

export const updateSettingsSchema = z.object({
  passThreshold: z.number().int().min(1).max(100),
  speedLimitKmh: z.number().int().min(5).max(120),
});
export type UpdateSettingsDto = z.infer<typeof updateSettingsSchema>;