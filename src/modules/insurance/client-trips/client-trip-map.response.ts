import { incidentMarkerSchema, tripMapSchema } from '@modules/trips/response';
import { z } from 'zod';

/** The normal trip map without the video clips: insurers never get video of a client. */
export const clientTripMapSchema = tripMapSchema.extend({
  incidents: z.array(incidentMarkerSchema.omit({ clipUrl: true })),
});
export type ClientTripMapDto = z.infer<typeof clientTripMapSchema>;
