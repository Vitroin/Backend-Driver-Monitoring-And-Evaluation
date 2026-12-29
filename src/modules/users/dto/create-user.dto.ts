import { Permission, UserGender, UserRole } from '@common/enums';
import { emailSchema, fullNameSchema, objectIdSchema } from '@common/types';
import { z } from 'zod';

export const CreateUserSchema = z.strictObject({
  email: emailSchema,
  fullName: fullNameSchema,
  // Optional: the frontend's invite and register forms only ask for a name and email
  gender: z
    .enum([UserGender.MALE, UserGender.FEMALE], {
      message: `Gender must be one of: ${UserGender.MALE}, ${UserGender.FEMALE}`,
    })
    .optional(),
  age: z
    .number({ message: 'Age must be a number' })
    .int({ message: 'Age must be a whole number' })
    .min(16, { message: 'Age must be at least 16' })
    .max(100, { message: 'Age must be at most 100' })
    .optional(),
  organization: objectIdSchema.meta({ description: 'Organization ID' }),
  role: z
    .enum(UserRole, { message: `Role must be one of: ${Object.values(UserRole).join(', ')}` })
    .refine((role): boolean => role !== UserRole.INDEPENDENT_DRIVER, { message: 'Independent drivers sign up themselves' }),
});

// permissions isn't in the request schema: only internal callers set it, already normalized (see inviteEmployee)
export type CreateUserDto = z.infer<typeof CreateUserSchema> & { permissions?: Permission[] };
