import { z } from 'zod';
import { ClaimStatus } from '../claim.model';

// POST /insurance/claims/:claimId/decision
export const decideClaimSchema = z.strictObject({
  status: z.enum([ClaimStatus.ACCEPTED, ClaimStatus.REJECTED]),
  reason: z.string().trim().min(3).max(500).meta({ description: 'The client reads this' }),
});
export type DecideClaimDto = z.infer<typeof decideClaimSchema>;

// POST /insurance/claims/:claimId/notes, and the reason for POST /insurance/claims/:claimId/reopen
export const claimNoteSchema = z.strictObject({
  text: z.string().trim().min(3).max(1000).meta({ description: 'Only claims staff see this' }),
});
export type ClaimNoteDto = z.infer<typeof claimNoteSchema>;
