import { invalid } from '@common/errors';
import { z } from 'zod';

/** What a fleet company carries and its driving-time limits. */
export type FleetPolicy = {
  cargoCategories: string[];
  carriesHazmat: boolean;
  parkedLimitMin: number;
  continuousDrivingLimitMin: number;
  breakMin: number;
  dailyDrivingLimitMin: number;
};

/** What an insurer asks a client to drive. */
export type AssessmentRequirements = { requiredTrips: number; minTripKm: number };

export const DEFAULT_FLEET_POLICY: FleetPolicy = {
  cargoCategories: ['General goods', 'Food and drinks', 'Construction materials', 'Parcels', 'Fuel and chemicals'],
  carriesHazmat: false,
  parkedLimitMin: 60,
  continuousDrivingLimitMin: 270,
  breakMin: 45,
  dailyDrivingLimitMin: 540,
};
export const DEFAULT_ASSESSMENT_REQUIREMENTS: AssessmentRequirements = { requiredTrips: 10, minTripKm: 5 };

export const fleetPolicySchema = z.strictObject({
  cargoCategories: z.array(z.string().trim()).max(100),
  carriesHazmat: z.boolean(),
  parkedLimitMin: z.number(),
  continuousDrivingLimitMin: z.number(),
  breakMin: z.number(),
  dailyDrivingLimitMin: z.number(),
});
export const assessmentRequirementsSchema = z.strictObject({ requiredTrips: z.number(), minTripKm: z.number() });

const within = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

export function checkFleetPolicy(policy: FleetPolicy): FleetPolicy {
  const categories = policy.cargoCategories.filter(Boolean);
  const names = new Set(categories.map((name) => name.toLowerCase()));
  const refuse = (field: string, message: string) => invalid(`org.policies.errors.${field}`, message);
  if (!categories.length || categories.length > 20 || names.size !== categories.length) {
    throw refuse('categories', '1 to 20 different cargo categories');
  }
  if (categories.some((name) => name.length < 2 || name.length > 40)) {
    throw refuse('categories', 'A cargo category has 2 to 40 characters');
  }
  if (!within(policy.parkedLimitMin, 10, 240)) throw refuse('parked', '10 to 240 minutes');
  if (!within(policy.continuousDrivingLimitMin, 60, 720)) throw refuse('continuous', '60 to 720 minutes');
  if (!within(policy.breakMin, 15, 120)) throw refuse('break', '15 to 120 minutes');
  if (
    !within(policy.dailyDrivingLimitMin, 120, 960) ||
    policy.dailyDrivingLimitMin < policy.continuousDrivingLimitMin
  ) {
    throw refuse('daily', '120 to 960 minutes, and not less than the limit without a break');
  }
  return { ...policy, cargoCategories: categories };
}

export function checkAssessmentRequirements(requirements: AssessmentRequirements): AssessmentRequirements {
  if (!within(requirements.requiredTrips, 3, 100)) {
    throw invalid('org.assessment.errors.requiredTrips', '3 to 100 trips');
  }
  if (!within(requirements.minTripKm, 1, 100)) throw invalid('org.assessment.errors.minTripKm', '1 to 100 km');
  return requirements;
}
