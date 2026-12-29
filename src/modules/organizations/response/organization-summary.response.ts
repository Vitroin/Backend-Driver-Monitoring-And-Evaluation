import { z } from 'zod';
import { UserStatus } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { OrganizationTypes } from '../organizations.enum';

// The web app's OrganizationDto (its core/api/README.md §6.4)
export const organizationSummarySchema = z.object({
  _id: objectIdSchema,
  name: z.string(),
  type: z.enum(OrganizationTypes),
  settings: z.object({
    passThreshold: z.number(),
    speedLimitKmh: z.number(),
    // Not built in this API yet
    fleet: z.null(),
    assessment: z.null(),
  }),
  owner: z.object({ _id: objectIdSchema, name: z.string(), email: z.email(), status: z.enum(UserStatus) }).nullable(),
  employeeCount: z.number(),
  driverCount: z.number(),
  createdAt: z.iso.datetime(),
});
export type OrganizationSummaryDto = z.infer<typeof organizationSummarySchema>;
