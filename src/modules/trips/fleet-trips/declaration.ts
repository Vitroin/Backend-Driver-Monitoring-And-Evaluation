import { invalid } from '@common/errors';
import type { FleetPolicy } from '@modules/organizations/fleet-policy';
import { z } from 'zod';
import type { TripDeclaration } from '../trips.model';

const text = (max: number) =>
  z
    .string()
    .trim()
    .nullable()
    .default(null)
    .transform((value) => value || null)
    .refine((value) => !value || value.length <= max, { message: `At most ${max} characters` });

/** The job of a fleet trip, as the web app sends it. */
export const declarationSchema = z.strictObject({
  loaded: z.boolean(),
  cargoCategory: z.string().trim().nullable().default(null),
  hazmat: z.boolean().default(false),
  hazardClass: z.number().nullable().default(null),
  weightKg: z.number().nullable().default(null),
  reference: text(40),
  destination: text(80),
  notes: text(300),
});
export type DeclarationDto = z.infer<typeof declarationSchema>;

/** Checks the job against the company's own rules. What doesn't apply to it is cleared. */
export function checkDeclaration(dto: DeclarationDto, policy: FleetPolicy): TripDeclaration {
  const { loaded, cargoCategory, hazardClass, weightKg, reference, destination, notes } = dto;
  const always = { reference, destination, notes };
  if (!loaded) {
    return { loaded, cargoCategory: null, hazmat: false, hazardClass: null, weightKg: null, ...always };
  }
  if (!cargoCategory || !policy.cargoCategories.includes(cargoCategory)) {
    throw invalid('trips.declare.errors.cargo', 'Choose one of the company’s cargo categories');
  }
  const hazmat = dto.hazmat && policy.carriesHazmat;
  if (hazmat && !isWhole(hazardClass, 1, 9)) {
    throw invalid('trips.declare.errors.hazardClass', 'Hazardous goods need a class from 1 to 9');
  }
  if (weightKg !== null && !isWhole(weightKg, 1, 60_000)) {
    throw invalid('trips.declare.errors.weight', 'The weight is a whole number of kg up to 60000');
  }
  return { loaded, cargoCategory, hazmat, hazardClass: hazmat ? hazardClass : null, weightKg, ...always };
}

const isWhole = (value: number | null, min: number, max: number) =>
  value !== null && Number.isInteger(value) && value >= min && value <= max;
