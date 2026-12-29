import { UserRole } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { z } from 'zod';

export const invitationResponseSchema = z.object({
  name: z.string(),
  email: z.email(),
  username: z.string(),
  role: z.enum(UserRole),
  organization: z.object({ _id: objectIdSchema, name: z.string(), type: z.enum(OrganizationTypes) }),
  expiresAt: z.iso.datetime(),
});
export type InvitationResponseDto = z.infer<typeof invitationResponseSchema>;
