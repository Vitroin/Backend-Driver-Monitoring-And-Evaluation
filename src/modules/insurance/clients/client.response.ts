import { UserStatus } from '@common/enums';
import { calendarDateSchema, objectIdSchema } from '@common/types';
import { paginationSchema } from '@modules/trips/response';
import { z } from 'zod';
import { tripCountsSchema } from '../progress/trip-state';
import { ClientStatus } from './client.model';

export const clientSchema = z.object({
  _id: objectIdSchema,
  driver: z
    .object({
      _id: objectIdSchema,
      name: z.string().meta({ example: 'Youssef Nabil' }),
      email: z.email(),
      status: z.enum(UserStatus).meta({ description: 'waiting_for_activation = has not set a password yet' }),
    })
    .nullable(),
  car: z.string().meta({ example: 'Hyundai Elantra 2022, white' }),
  requiredTrips: z.number().int().meta({ example: 10 }),
  minTripKm: z.number().meta({ example: 5 }),
  tripCounts: tripCountsSchema,
  status: z.enum(ClientStatus),
  acceptedAt: z.iso.datetime().nullable().meta({ description: 'null = the client never accepted' }),
  yearlyPriceEgp: z.number().int().nullable().meta({ description: 'null = no price yet', example: 12500 }),
  declineReason: z.string().nullable().meta({ description: 'null = not declined', example: 'Too much speeding' }),
  insuredFrom: calendarDateSchema.nullable().meta({ description: 'null = not insured' }),
  insuredUntil: calendarDateSchema.nullable().meta({ description: 'The last insured day' }),
  createdAt: z.iso.datetime(),
});
export type ClientDto = z.infer<typeof clientSchema>;

export const clientsPageSchema = z.object({ clients: z.array(clientSchema), pagination: paginationSchema });
export type ClientsPageDto = z.infer<typeof clientsPageSchema>;

export const clientCountsSchema = z.object({
  total: z.number().int().meta({ example: 42 }),
  byStatus: z
    .record(z.enum(ClientStatus), z.number().int())
    .meta({ description: 'under_review = waiting for our decision' }),
  activePolicies: z
    .number()
    .int()
    .meta({ description: 'Insured today; policies whose year has ended are left out', example: 17 }),
});
export type ClientCountsDto = z.infer<typeof clientCountsSchema>;
