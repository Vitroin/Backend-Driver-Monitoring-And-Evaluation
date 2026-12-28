import { IncidentType } from '@common/enums';
import { z } from 'zod';

/** Facts about the client's driving. Only the insurer judges them: no risk level and no price here. */
export const clientReportSchema = z.object({
  trips: z.number().int().meta({ description: 'Valid trips; the report uses only these', example: 10 }),
  nightTrips: z.number().int().meta({ description: 'Trips started between 22:00 and 06:00, Egypt time', example: 2 }),
  firstTripAt: z.iso.datetime(),
  lastTripAt: z.iso.datetime(),
  distanceKm: z.number().meta({ example: 124.5 }),
  durationSeconds: z.number().meta({ example: 14400 }),
  averageSpeedKmh: z.number().nullable().meta({ description: 'Distance over driving time, stops included', example: 31.1 }),
  topSpeedKmh: z.number().nullable().meta({ description: 'Highest speed in any of the trips', example: 96 }),
  averageScore: z.number().nullable().meta({ description: 'Mean of the trip scores', example: 87.5 }),
  incidents: z.number().int().meta({ example: 14 }),
  incidentsPer100Km: z
    .number()
    .nullable()
    .meta({ description: 'Compares clients who drove different distances', example: 11.2 }),
  incidentsByType: z
    .array(z.object({ type: z.enum(IncidentType), count: z.number().int(), pointsLost: z.number() }))
    .meta({ description: 'Most points lost first; types that never happened are left out' }),
});
export type ClientReportDto = z.infer<typeof clientReportSchema>;
