import { emailSchema, fullNameSchema } from '@common/types';
import { z } from 'zod';
import { CreateOrganizationSchema } from './create-organization.dto';

/** What the web app's admin page sends. */
export const registerOrganizationSchema = z.strictObject({
  name: CreateOrganizationSchema.shape.name,
  type: CreateOrganizationSchema.shape.organizationType,
  owner: z.strictObject({ name: fullNameSchema, email: emailSchema }),
});
export type RegisterOrganizationDto = z.infer<typeof registerOrganizationSchema>;
