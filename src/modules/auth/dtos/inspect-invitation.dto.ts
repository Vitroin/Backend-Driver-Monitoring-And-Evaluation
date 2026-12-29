import { z } from 'zod';
import { oneTimeTokenSchema } from './password.schema';

export const inspectInvitationSchema = z.strictObject({ token: oneTimeTokenSchema });
export type InspectInvitationDto = z.infer<typeof inspectInvitationSchema>;
