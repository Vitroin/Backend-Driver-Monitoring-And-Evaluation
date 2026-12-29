import { Language } from '@common/enums';
import { fullNameSchema } from '@common/types';
import { z } from 'zod';

export const updateProfileSchema = z.strictObject({
  name: fullNameSchema.optional(),
  language: z.enum(Language).optional(),
});
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
