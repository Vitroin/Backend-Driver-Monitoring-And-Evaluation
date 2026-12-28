import { z } from 'zod';
import { claimCountsSchema } from '../claims/claim.response';
import { clientCountsSchema } from '../clients/client.response';

// GET /insurance/overview
export const overviewSchema = z.object({
  clients: clientCountsSchema.nullable().meta({ description: 'null without DRIVERS_VIEW' }),
  claims: claimCountsSchema.nullable().meta({ description: 'null without CLAIMS_MANAGE' }),
});
export type OverviewDto = z.infer<typeof overviewSchema>;
