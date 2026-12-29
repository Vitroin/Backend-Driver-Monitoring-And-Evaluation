import { calendarDateSchema } from '@common/types';
import { z } from 'zod';
import { egyptianPlateSchema } from './egyptian-plate.schema';

export const vehicleLabelSchema = z.string().trim().min(1).max(60).meta({ example: 'Van 3' });

// Shared by create and update. No .default() here: on update it would overwrite the fields that weren't sent
export const vehicleDetailFields = {
  plate: egyptianPlateSchema.nullable().optional(),
  manufacturer: z.string().trim().min(1).max(60).nullable().optional().meta({ example: 'Toyota' }),
  model: z.string().trim().min(1).max(60).nullable().optional().meta({ example: 'Hiace' }),
  year: z.number().int().min(1950).max(2100).nullable().optional().meta({ example: 2022 }),
  speedLimitKmh: z.number().int().min(5).max(120).nullable().optional().meta({
    description: "Replaces the organization's speed limit for this vehicle; null = use the organization's",
    example: 80,
  }),
  type: z
    .string()
    .trim()
    .max(60)
    .nullable()
    .transform((type) => type || null)
    .optional()
    .meta({ description: 'Free text', example: 'Go-kart' }),
  calibration: z
    .strictObject({
      wheelCircumferenceM: z.number().min(0.1).max(10),
      pulsesPerRevolution: z.number().min(1).max(10_000),
      imuMounting: z.string().trim().max(100),
    })
    .optional()
    .meta({ description: 'What the in-vehicle unit needs to know about the vehicle' }),
  maxLoadKg: z.number().min(1).max(100_000).nullable().optional().meta({ example: 1200 }),
  hazmatApproved: z.boolean().optional().meta({ description: 'May carry hazardous goods' }),
  registrationExpiresOn: calendarDateSchema.nullable().optional(),
  insuranceExpiresOn: calendarDateSchema.nullable().optional(),
};
