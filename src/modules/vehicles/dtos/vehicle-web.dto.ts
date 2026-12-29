import { VehicleClass } from '@common/enums';
import { calendarDateSchema } from '@common/types';
import { z } from 'zod';

/** The web app's vehicle statuses. */
export const WEB_VEHICLE_STATUSES = ['ACTIVE', 'IN_MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED'] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

/** What only fleets record about a vehicle. It is sent whole. */
export const fleetProfileSchema = z.strictObject({
  plate: z
    .string()
    .trim()
    .transform((plate) => plate.toUpperCase().replace(/\s+/g, ' '))
    .pipe(z.string().min(2).max(15)),
  vehicleClass: z.enum(VehicleClass),
  make: optionalText(40),
  model: optionalText(40),
  year: z.number().int().min(1980).max(2100).nullable(),
  vin: optionalText(17).transform((vin) => vin?.toUpperCase() ?? null),
  payloadKg: z.number().int().min(1).max(60_000).nullable(),
  approvedForHazmat: z.boolean(),
  speedLimitKmh: z.number().int().min(5).max(160).nullable().meta({ description: "null = the company's limit" }),
  status: z.enum(WEB_VEHICLE_STATUSES),
  registrationExpiresOn: calendarDateSchema.nullable(),
  insuranceExpiresOn: calendarDateSchema.nullable(),
});
export type FleetProfileDto = z.infer<typeof fleetProfileSchema>;

const calibrationSchema = z
  .strictObject({
    wheelCircumferenceM: z.number().min(0.1).max(10),
    pulsesPerRevolution: z.number().min(1).max(10_000),
    imuMounting: z.string().trim().max(100),
  })
  .meta({ description: 'What the unit in the car needs to know about the vehicle' });

// POST /vehicles
export const createVehicleSchema = z.strictObject({
  label: z
    .string()
    .trim()
    .max(60)
    .meta({ description: 'Fleets may leave it empty: the plate is used', example: 'Van 3' }),
  type: z.string().trim().max(80).meta({ example: 'Go-kart' }),
  calibration: calibrationSchema,
  fleet: fleetProfileSchema.nullable().default(null).meta({ description: 'Fleets only, and required for them' }),
});
export type CreateVehicleDto = z.infer<typeof createVehicleSchema>;

// PATCH /vehicles/:vehicleId. Only the fields sent are changed
export const updateVehicleSchema = z
  .strictObject({
    label: z.string().trim().max(60).optional(),
    type: z.string().trim().max(80).optional(),
    calibration: calibrationSchema.optional(),
    fleet: fleetProfileSchema.optional(),
  })
  .refine((dto) => Object.values(dto).some((value) => value !== undefined), { message: 'Send at least one field' });
export type UpdateVehicleDto = z.infer<typeof updateVehicleSchema>;
