import { z } from 'zod';
import { clientSchema } from '../clients/client.response';

export const myInsuranceSchema = clientSchema
  .omit({ _id: true, driver: true, createdAt: true })
  .extend({ insurer: z.string().meta({ example: 'Nile Insurance' }) });
export type MyInsuranceDto = z.infer<typeof myInsuranceSchema>;
