import { CreateUserSchema, type CreateUserDto } from '@modules/users/dto/create-user.dto';

/** Inviting a user takes the same fields as creating one; the password is set by the user when they accept. */
export const inviteUserSchema = CreateUserSchema;

export type InviteUserDto = CreateUserDto;
