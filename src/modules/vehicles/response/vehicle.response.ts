import { VehicleStatus } from '@common/enums';
import { calendarDateSchema, objectIdSchema } from '@common/types';
import { z } from 'zod';

export const vehicleResponseSchema = z.object({
  _id: objectIdSchema.meta({ example: '6ad24e609609bf3649c97cdf' }),
  label: z.string().meta({ example: 'Van 3' }),
  plate: z.string().nullable().meta({ example: 'س ص ع 1234' }),
  manufacturer: z.string().nullable().meta({ example: 'Toyota' }),
  model: z.string().nullable().meta({ example: 'Hiace' }),
  year: z.number().nullable().meta({ example: 2022 }),
  status: z.enum(VehicleStatus),
  speedLimitKmh: z.number().nullable().meta({ description: "null = the organization's limit applies", example: 80 }),
  type: z.string().nullable().meta({ example: 'Go-kart' }),
  calibration: z
    .object({ wheelCircumferenceM: z.number(), pulsesPerRevolution: z.number(), imuMounting: z.string() })
    .nullable(),
  maxLoadKg: z.number().nullable().meta({ example: 1200 }),
  hazmatApproved: z.boolean(),
  registrationExpiresOn: calendarDateSchema.nullable(),
  insuranceExpiresOn: calendarDateSchema.nullable(),
  createdAt: z.iso.datetime().meta({ example: '2026-12-23T09:30:00.000Z' }),
});
export type VehicleResponseDto = z.infer<typeof vehicleResponseSchema>;
