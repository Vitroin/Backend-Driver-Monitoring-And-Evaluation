import { z } from 'zod';
import { clientTermsFields } from '../clients/dtos';

// POST /me/insurance/accept: the terms the client read, so they can't accept ones that changed meanwhile
export const acceptTermsSchema = z.strictObject({
  requiredTrips: clientTermsFields.requiredTrips,
  minTripKm: clientTermsFields.minTripKm,
});
export type AcceptTermsDto = z.infer<typeof acceptTermsSchema>;
