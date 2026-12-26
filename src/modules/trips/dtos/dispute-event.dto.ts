import { z } from 'zod';

// POST /events/:id/dispute
export const disputeEventSchema = z.strictObject({
  comment: z.string().trim().min(3).max(1000).meta({ example: 'A child ran into the road, I had to brake' }),
});
export type DisputeEventDto = z.infer<typeof disputeEventSchema>;
