import { Permission, UserRole, UserStatus } from '@common/enums';
import { emailSchema, fullNameSchema } from '@common/types';
import { z } from 'zod';

const permissionsSchema = z.array(z.enum(Permission));

// POST /organizations/me/employees
export const inviteOwnEmployeeSchema = z.strictObject({
  name: fullNameSchema,
  email: emailSchema,
  role: z.enum(UserRole),
  permissions: permissionsSchema.default([]),
});
export type InviteOwnEmployeeDto = z.infer<typeof inviteOwnEmployeeSchema>;

// PATCH /organizations/me/employees/:employeeId. Only the fields sent are changed
export const updateEmployeeSchema = z.strictObject({
  name: fullNameSchema.optional(),
  role: z.enum(UserRole).optional(),
  permissions: permissionsSchema.optional(),
  status: z.enum([UserStatus.ACTIVE, UserStatus.INACTIVE]).optional(),
});
export type UpdateEmployeeDto = z.infer<typeof updateEmployeeSchema>;
