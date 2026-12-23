import { Injectable } from '@nestjs/common';
import { roundToOneDecimal } from '../helpers/trip-scoring';
import { TripStatsRepository, type TripSums } from './trip-stats.repository';

export type DrivingStats = {
  trips: number;
  distanceKm: number;
  durationSeconds: number;
  incidents: number;
  incidentsPer100Km: number | null; // null without distance, not 0
  averageScore: number | null;
  lastTripAt: string | null;
};

export const NO_DRIVING: DrivingStats = {
  trips: 0,
  distanceKm: 0,
  durationSeconds: 0,
  incidents: 0,
  incidentsPer100Km: null,
  averageScore: null,
  lastTripAt: null,
};

/** Driving figures over a period. `match` is the viewer's scope (scopeMatch()), so the figures stay inside it. */
@Injectable()
export class TripStatsService {
  constructor(private readonly statsRepository: TripStatsRepository) {}

  async overall(match: Record<string, unknown>, from: Date, to = new Date()): Promise<DrivingStats> {
    const [sums] = await this.statsRepository.sum(null, match, from, to);
    return sums ? toStats(sums) : NO_DRIVING;
  }

  /** By driver or vehicle id. The ones without trips in the period are missing. */
  async per(field: 'driver' | 'vehicleId', match: Record<string, unknown>, from: Date): Promise<Map<string, DrivingStats>> {
    const rows = await this.statsRepository.sum(`$${field}`, match, from, new Date());
    return new Map(rows.map((row) => [String(row._id), toStats(row)]));
  }
}

function toStats({ trips, distanceKm, durationSeconds, incidents, averageScore, lastTripAt }: TripSums): DrivingStats {
  return {
    trips,
    distanceKm: roundToOneDecimal(distanceKm),
    durationSeconds,
    incidents,
    incidentsPer100Km: distanceKm > 0 ? roundToOneDecimal((incidents / distanceKm) * 100) : null,
    averageScore: roundToOneDecimal(averageScore),
    lastTripAt: lastTripAt.toISOString(),
  };
}
