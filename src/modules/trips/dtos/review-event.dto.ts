import { IncidentAction, ReviewStatus } from '@common/enums';
import { z } from 'zod';

// PENDING is only the starting state; a reviewer confirms the event or dismisses it as a false detection
export const reviewEventSchema = z
  .strictObject({
    status: z.enum([ReviewStatus.CONFIRMED, ReviewStatus.FALSE_POSITIVE], {
      message: `Status must be ${ReviewStatus.CONFIRMED} or ${ReviewStatus.FALSE_POSITIVE}`,
    }),
    comment: z.string().trim().max(1000).nullable().default(null).meta({ description: 'For staff; not shown to the driver' }),
    action: z.enum(IncidentAction).nullable().default(null).meta({ description: 'Only for a confirmed event' }),
    reply: z.string().trim().min(1).max(1000).nullable().default(null).meta({ description: "Answers the driver's open dispute" }),
  })
  .refine(({ status, action }) => status === ReviewStatus.CONFIRMED || !action, {
    message: 'Only a confirmed event can have an action',
    path: ['action'],
  });

export type ReviewEventDto = z.infer<typeof reviewEventSchema>;
