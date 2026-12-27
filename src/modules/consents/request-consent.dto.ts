import { emailSchema } from '@common/types';
import { z } from 'zod';

// POST /consents/requests
export const requestConsentSchema = z.strictObject({ email: emailSchema });
export type RequestConsentDto = z.infer<typeof requestConsentSchema>;
