import { CreateUserSchema } from '@modules/users/dto/create-user.dto';
import { z } from 'zod';

// PUT /organizations/:organizationId/owner. fullName is only used when someone new is invited
export const changeOwnerSchema = CreateUserSchema.pick({ fullName: true, email: true });
export type ChangeOwnerDto = z.infer<typeof changeOwnerSchema>;
