import { z } from 'zod';
import { clientSchema } from '../clients/client.response';

export const myInsuranceSchema = clientSchema
  .pick({ car: true, requiredTrips: true, minTripKm: true, tripCounts: true, status: true, acceptedAt: true })
  .extend({ insurer: z.string().meta({ example: 'Nile Insurance' }) });
export type MyInsuranceDto = z.infer<typeof myInsuranceSchema>;
