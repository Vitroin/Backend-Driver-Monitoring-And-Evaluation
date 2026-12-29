import { z } from 'zod';
import { Language, Permission, UserRole, UserStatus } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';

// The web app's UserDto (its core/api/README.md §6.3)
export const profileResponseSchema = z.object({
  _id: objectIdSchema,
  name: z.string(),
  email: z.email(),
  role: z.enum(UserRole),
  organization: z.object({ _id: objectIdSchema, name: z.string(), type: z.enum(OrganizationTypes) }).nullable(),
  permissions: z.array(z.enum(Permission)),
  language: z.enum(Language),
  status: z.enum(UserStatus),
  createdAt: z.iso.datetime(),
});
export type ProfileResponseDto = z.infer<typeof profileResponseSchema>;
