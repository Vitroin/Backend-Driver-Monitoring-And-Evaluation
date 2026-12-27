import { z } from 'zod';
import { clientTermsFields } from './register-client.dto';

// PATCH /insurance/clients/:clientId. Only the fields sent are changed
export const updateClientSchema = z
  .strictObject(clientTermsFields)
  .partial()
  .refine((dto) => Object.keys(dto).length > 0, { message: 'Send at least one field' });
export type UpdateClientDto = z.infer<typeof updateClientSchema>;
