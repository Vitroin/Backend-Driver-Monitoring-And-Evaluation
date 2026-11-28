import { Permission } from '@common/enums';
import { CreateUserSchema } from '@modules/users/dto/create-user.dto';
import { z } from 'zod';

/** The employee's details, validated the same way as when creating a user, plus the permissions granted. Their role comes from the organization's type (EMPLOYEE_ROLES). */
export const InviteEmployeeSchema = CreateUserSchema.pick({ fullName: true, email: true, age: true, gender: true }).extend({
  permissions: z
    .array(z.enum(Permission, { message: `Permission must be one of: ${Object.values(Permission).join(', ')}` }))
    .default([]),
});

export type InviteEmployeeDto = z.infer<typeof InviteEmployeeSchema>;
