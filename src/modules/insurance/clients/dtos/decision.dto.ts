import { z } from 'zod';

// POST /insurance/clients/:clientId/offer. The client sends the same price back to accept it (POST /me/insurance/offer/accept)
export const offerSchema = z.strictObject({
  yearlyPriceEgp: z.number().int().min(1).max(10_000_000).meta({ description: 'EGP for one year', example: 12500 }),
});
export type OfferDto = z.infer<typeof offerSchema>;

// POST /insurance/clients/:clientId/decline
export const declineSchema = z.strictObject({
  reason: z.string().trim().min(3).max(500).meta({ description: 'The client reads this', example: 'Too much speeding' }),
});
export type DeclineDto = z.infer<typeof declineSchema>;
