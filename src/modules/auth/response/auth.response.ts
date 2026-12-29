import { z } from 'zod';
import { Language, Permission, UserRole, UserStatus } from '@common/enums';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { objectIdSchema } from '@common/types';

export const userResponseSchema = z.object({
  id: objectIdSchema.meta({ example: '9f3175354c863c635b87ad30' }),
  username: z.string().meta({ example: 'driver1' }),
  fullName: z.string().meta({ example: 'Youssef Nabil' }),
  email: z.email().meta({ example: 'jane@example.com' }),
  role: z.enum(UserRole),
  status: z.enum(UserStatus),
  permissions: z.array(z.enum(Permission)).meta({ description: 'What the user may do in their organization' }),
  organization: z
    .object({ id: objectIdSchema, name: z.string(), type: z.enum(OrganizationTypes) })
    .nullable()
    .meta({ description: 'null for super admins and independent drivers' }),
  language: z.enum(Language),
  createdAt: z.iso.datetime(),
  mustChangePassword: z.boolean().meta({ description: 'True if the user must set a new password before continuing' }),
});
export type UserResponseDto = z.infer<typeof userResponseSchema>;

export const tokensResponseSchema = z.object({
  accessToken: z.string().meta({
    description: 'Short-lived JWT. Send it as "Authorization: Bearer <token>"',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVC...',
  }),
  refreshToken: z.string().meta({
    description: 'Single-use token for POST /auth/refresh. Every refresh returns a new one',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVC...',
  }),
});
export type TokensResponseDto = z.infer<typeof tokensResponseSchema>;

export const loginDataSchema = z.discriminatedUnion('passwordChangeRequired', [
  z.object({
    passwordChangeRequired: z.literal(false),
    tokens: tokensResponseSchema,
    user: userResponseSchema,
  }),
  z.object({
    passwordChangeRequired: z.literal(true),
    passwordChangeToken: z
      .string()
      .meta({ description: 'Single-use token for POST /auth/forced-change-password. Expires in 15 minutes' }),
  }),
]);
export type LoginDataDto = z.infer<typeof loginDataSchema>;

export const changePasswordDataSchema = z.object({ tokens: tokensResponseSchema });


export const registeredDriverSchema = z.object({ tokens: tokensResponseSchema, user: userResponseSchema });
