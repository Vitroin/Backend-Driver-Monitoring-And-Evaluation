import { Permission } from '@common/enums';
import { z } from 'zod';

/** The employee's complete new list of permissions. It replaces the old list; implied permissions are added by the server. */
export const updateEmployeePermissionsSchema = z.strictObject({
  permissions: z.array(
    z.enum(Permission, { message: `Permission must be one of: ${Object.values(Permission).join(', ')}` }),
  ),
});

export type UpdateEmployeePermissionsDto = z.infer<typeof updateEmployeePermissionsSchema>;
