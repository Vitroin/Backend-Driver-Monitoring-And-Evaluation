import { TripRisk, VehicleStatus } from '@common/enums';
import { objectIdSchema } from '@common/types';
import { z } from 'zod';

const drivingStatsSchema = z.object({
  trips: z.number().int().meta({ description: 'Completed trips in the period', example: 18 }),
  distanceKm: z.number().meta({ example: 642.5 }),
  durationSeconds: z.number().meta({ example: 48600 }),
  incidents: z.number().int().meta({ description: 'False detections are left out', example: 23 }),
  incidentsPer100Km: z.number().nullable().meta({ description: 'null without distance', example: 3.6 }),
  averageScore: z.number().nullable().meta({ description: 'null without trips', example: 81.4 }),
  lastTripAt: z.iso.datetime().nullable().meta({ description: 'null if there was no trip in the period' }),
});

const driverStatsSchema = drivingStatsSchema.extend({
  _id: objectIdSchema.meta({ example: '665f1c2e8b3e4a1d2c9f0a13' }),
  name: z.string().meta({ example: 'Youssef Nabil' }),
  risk: z.enum(TripRisk).nullable(),
});

// GET /fleet/overview
export const fleetOverviewSchema = drivingStatsSchema.extend({
  drivers: z.number().int().meta({ description: 'Drivers you can see, without deactivated ones', example: 12 }),
  vehicles: z.number().int().meta({ description: "The company's vehicles, without retired ones", example: 8 }),
  scoreChange: z.number().nullable().meta({
    description: 'averageScore minus the average of the period before; null if either has no trips',
    example: 2.3,
  }),
  highRiskDrivers: z.array(driverStatsSchema).meta({ description: 'Average score below 65, lowest first, at most 5' }),
});
export type FleetOverviewDto = z.infer<typeof fleetOverviewSchema>;

// GET /fleet/drivers
export const fleetDriverSchema = driverStatsSchema.extend({
  rank: z.number().int().nullable().meta({
    description: '1 = fewest incidents per 100 km. null under 100 km, which is too little to compare',
    example: 1,
  }),
});
export type FleetDriverDto = z.infer<typeof fleetDriverSchema>;

// GET /fleet/vehicles
export const fleetVehicleSchema = drivingStatsSchema.extend({
  _id: objectIdSchema.meta({ example: '6ad24e609609bf3649c97cdf' }),
  label: z.string().meta({ example: 'Van 3' }),
  plate: z.string().nullable().meta({ example: 'س ص ع 1234' }),
  status: z.enum(VehicleStatus),
});
export type FleetVehicleDto = z.infer<typeof fleetVehicleSchema>;
