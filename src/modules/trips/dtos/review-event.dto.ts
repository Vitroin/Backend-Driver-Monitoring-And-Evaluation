import { ReviewStatus } from '@common/enums';
import { z } from 'zod';

// PENDING is only the starting state; a reviewer confirms the event or dismisses it as a false detection
export const reviewEventSchema = z.strictObject({
  status: z.enum([ReviewStatus.CONFIRMED, ReviewStatus.FALSE_POSITIVE], {
    message: `Status must be ${ReviewStatus.CONFIRMED} or ${ReviewStatus.FALSE_POSITIVE}`,
  }),
  comment: z.string().trim().max(1000).nullable().default(null),
});

export type ReviewEventDto = z.infer<typeof reviewEventSchema>;
