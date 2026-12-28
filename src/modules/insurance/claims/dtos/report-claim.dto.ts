import { z } from 'zod';

// POST /me/insurance/claims. Photos and videos are added afterwards (see evidence.dto.ts)
export const reportClaimSchema = z.strictObject({
  occurredAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .refine((date) => date <= new Date(), { message: 'Must be in the past' })
    .meta({ example: '2026-12-27T14:30:00.000Z' }),
  place: z.string().trim().min(3).max(200).meta({ example: '6 October Bridge, towards Nasr City' }),
  description: z.string().trim().min(10).max(2000).meta({ example: 'A car hit mine from behind while I was stopped.' }),
});
export type ReportClaimDto = z.infer<typeof reportClaimSchema>;
