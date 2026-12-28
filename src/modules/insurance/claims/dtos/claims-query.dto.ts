import { z } from 'zod';
import { ClaimStatus } from '../claim.model';

// GET /insurance/claims
export const claimsQuerySchema = z.strictObject({
  status: z.enum(ClaimStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ClaimsQueryDto = z.infer<typeof claimsQuerySchema>;
