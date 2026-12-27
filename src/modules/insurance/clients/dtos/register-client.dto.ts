import { emailSchema, fullNameSchema } from '@common/types';
import { z } from 'zod';

// What the insurer asks for. Can be corrected until the client answers (see update-client.dto.ts)
export const clientTermsFields = {
  car: z.string().trim().min(2).max(80).meta({ example: 'Hyundai Elantra 2022, white' }),
  requiredTrips: z.number().int().min(1).max(100).meta({ description: 'Trips the client must drive', example: 10 }),
  minTripKm: z.number().min(0).max(500).meta({ description: 'Shorter trips do not count', example: 5 }),
};

// POST /insurance/clients
export const registerClientSchema = z.strictObject({
  name: fullNameSchema,
  email: emailSchema,
  ...clientTermsFields,
});
export type RegisterClientDto = z.infer<typeof registerClientSchema>;
