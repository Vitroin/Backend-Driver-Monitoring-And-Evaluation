import { emailSchema, fullNameSchema, usernameSchema } from '@common/types';
import { z } from 'zod';
import { newPasswordSchema } from './password.schema';

/** Someone who signs up alone, without an organization. They choose their own username. */
export const registerDriverSchema = z.strictObject({
  fullName: fullNameSchema,
  email: emailSchema,
  username: usernameSchema.regex(/^[\p{L}\p{N}._-]+$/u, {
    message: 'Username may only have letters, numbers, dots, dashes and underscores',
  }),
  password: newPasswordSchema,
});
export type RegisterDriverDto = z.infer<typeof registerDriverSchema>;
