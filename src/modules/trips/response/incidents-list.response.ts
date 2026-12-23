import { incidentsOverviewSchema } from '@modules/incidents/response/incidents-overall.response';
import { z } from 'zod';
import { paginationSchema } from './trip.response';

// GET /incidents: one page of incidents, with counts over every page
export const incidentsListSchema = incidentsOverviewSchema.extend({ pagination: paginationSchema });
export type IncidentsListDto = z.infer<typeof incidentsListSchema>;
