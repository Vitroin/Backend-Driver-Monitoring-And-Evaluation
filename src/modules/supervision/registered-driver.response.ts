import { TripRisk, UserStatus } from '@common/enums';
import { calendarDateSchema, objectIdSchema } from '@common/types';
import { z } from 'zod';

const personSchema = z.object({ _id: objectIdSchema, name: z.string() });

// The web app's RegisteredDriverDto
export const registeredDriverSchema = z.object({
  _id: objectIdSchema,
  name: z.string(),
  email: z.email(),
  status: z.enum(UserStatus),
  instructor: personSchema.nullable().meta({ description: 'Driving schools only' }),
  vehicle: z.object({ _id: objectIdSchema, label: z.string() }).nullable().meta({ description: 'Fleets only' }),
  fleet: z
    .object({
      licenseExpiresOn: calendarDateSchema.nullable(),
      hazmatQualified: z.boolean(),
      managers: personSchema.array(),
    })
    .nullable()
    .meta({ description: 'Fleets only' }),
  employeeAccount: z.boolean(),
  summary: z.object({
    longTermScore: z.number().nullable(),
    riskLevel: z.enum(TripRisk).nullable(),
    tripCount: z.number(),
    lastTripAt: z.iso.datetime().nullable(),
  }),
  createdAt: z.iso.datetime(),
});
export type RegisteredDriverDto = z.infer<typeof registeredDriverSchema>;
