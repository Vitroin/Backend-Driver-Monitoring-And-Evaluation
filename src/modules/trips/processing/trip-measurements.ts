import { roundToOneDecimal } from '../helpers/trip-scoring';
import type { TelemetrySampleDto } from '../ingestion/dtos';
import type { Trip } from '../trips.model';

export type TripMeasurements = Pick<Trip, 'durationSeconds' | 'distanceKm' | 'averageSpeedKmh' | 'topSpeedKmh'>;
type Reading = Pick<TelemetrySampleDto, 'recordedAt' | 'speedKmh' | 'latitude' | 'longitude'>;

/** Longer without a reading is a gap: the car was out of the phone's reach, or the app was closed. */
const MAX_STEP_MS = 2000;
const HOUR_MS = 60 * 60 * 1000;
const EARTH_RADIUS_KM = 6371;

/**
 * Adds up a trip's readings one by one, so a long trip is never all in memory.
 *
 * Distance is speed × time. Across a gap it is the straight line between the GPS positions, so it is never more than
 * was driven. What the readings can't tell stays null, never 0.
 */
export class TripMeasurer {
  private first: number | null = null;
  private last: Reading | null = null;
  private distanceKm = 0;
  private topSpeedKmh: number | null = null;

  add(reading: Reading): void {
    const { last } = this;
    if (last && reading.recordedAt <= last.recordedAt) return; // sent twice, or out of order
    this.first ??= reading.recordedAt;
    if (last) this.distanceKm += distanceBetween(last, reading);
    if (reading.speedKmh !== null) this.topSpeedKmh = Math.max(this.topSpeedKmh ?? 0, reading.speedKmh);
    this.last = reading;
  }

  result(): TripMeasurements {
    const durationMs = this.first === null || this.last === null ? null : this.last.recordedAt - this.first;
    const distanceKm = this.topSpeedKmh === null ? null : this.distanceKm; // no speed was ever measured
    return {
      durationSeconds: durationMs === null ? null : Math.round(durationMs / 1000),
      distanceKm: distanceKm === null ? null : Math.round(distanceKm * 100) / 100,
      averageSpeedKmh:
        distanceKm === null || !durationMs ? null : roundToOneDecimal(distanceKm / (durationMs / HOUR_MS)),
      topSpeedKmh: this.topSpeedKmh === null ? null : roundToOneDecimal(this.topSpeedKmh),
    };
  }
}

function distanceBetween(from: Reading, to: Reading): number {
  const stepMs = to.recordedAt - from.recordedAt;
  if (stepMs > MAX_STEP_MS) return straightLineKm(from, to);
  if (from.speedKmh === null || to.speedKmh === null) return 0;
  return ((from.speedKmh + to.speedKmh) / 2) * (stepMs / HOUR_MS);
}

/** The haversine formula; 0 when either position is unknown. */
function straightLineKm(from: Reading, to: Reading): number {
  if (from.latitude === null || from.longitude === null || to.latitude === null || to.longitude === null) return 0;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const a =
    Math.sin(radians(to.latitude - from.latitude) / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(radians(to.longitude - from.longitude) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}
