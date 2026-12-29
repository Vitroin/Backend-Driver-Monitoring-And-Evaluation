import { z } from 'zod';
import { userResponseSchema } from '@modules/auth/response/auth.response';

// The same shape as the logged in user, so the web app reads both the same way
export const userListItemSchema = userResponseSchema.omit({ mustChangePassword: true });
export type UserListItemDto = z.infer<typeof userListItemSchema>;
