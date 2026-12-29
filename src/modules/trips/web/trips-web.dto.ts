import { IncidentType, ReviewStatus, TripStatus } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { z } from 'zod';
import { driverIdSchema } from '../dtos/trips-query.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

/** What the web app sorts by, and the field it is stored in. */
export const TRIP_SORT_FIELDS = {
  startedAt: 'startedAt',
  'score.value': 'score',
  'metrics.distanceM': 'distanceKm',
  'metrics.durationSec': 'durationSeconds',
} as const;
const SORT_KEYS = Object.keys(TRIP_SORT_FIELDS) as (keyof typeof TRIP_SORT_FIELDS)[];

// GET /trips
export const tripsListQuerySchema = z
  .strictObject({
    q: z.string().trim().min(1).max(100).optional().meta({ description: 'Part of the code, driver name or vehicle' }),
    driverId: driverIdSchema.optional(),
    managerId: objectIdSchema.optional().meta({ description: 'Fleets: only the drivers assigned to this manager' }),
    vehicleId: objectIdSchema.optional(),
    status: z.enum(TripStatus).optional(),
    eventType: z
      .enum(IncidentType)
      .optional()
      .meta({ description: 'Only trips with at least one incident of this type' }),
    from: z.iso
      .date()
      .transform((day) => new Date(day))
      .optional(),
    // The whole last day is included
    to: z.iso
      .date()
      .transform((day) => new Date(Date.parse(day) + DAY_MS - 1))
      .optional(),
    sort: z
      .string()
      .regex(new RegExp(`^-?(${SORT_KEYS.map((key) => key.replace('.', '\\.')).join('|')})$`))
      .default('-startedAt'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(1000).default(10), // the CSV export asks for 1000
  })
  .refine(({ from, to }) => !from || !to || from <= to, { message: '`from` must be before `to`', path: ['from'] });
export type TripsListQueryDto = z.infer<typeof tripsListQuerySchema>;

// GET /events
export const eventsQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(200).default(10),
  minSeverity: z.coerce.number().int().min(1).max(3).default(1),
  driverId: driverIdSchema.optional(),
  from: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .optional(),
});
export type EventsQueryDto = z.infer<typeof eventsQuerySchema>;

// PATCH /trips/:tripId/decision
export const decisionSchema = z.strictObject({
  result: z.enum(['PASS', 'FAIL']),
  notes: z.string().trim().max(1000).default(''),
});
export type DecisionDto = z.infer<typeof decisionSchema>;

// PATCH /events/:id/review
export const reviewSchema = z.strictObject({
  status: z.enum([ReviewStatus.CONFIRMED, ReviewStatus.FALSE_POSITIVE]),
  comment: z.string().trim().max(500).nullable().default(null),
});
export type ReviewDto = z.infer<typeof reviewSchema>;

// POST /events/:id/dispute
export const disputeSchema = z.strictObject({ comment: z.string().trim().min(5).max(500) });
export type DisputeDto = z.infer<typeof disputeSchema>;
