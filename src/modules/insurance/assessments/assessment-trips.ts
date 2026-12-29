import { IncidentType, TripStatus } from '@common/enums';
import type { AssessmentRequirements } from '@modules/organizations/fleet-policy';
import {
  average,
  LOW_RISK_MIN_SCORE,
  MEDIUM_RISK_MIN_SCORE,
  riskForScore,
  roundToOneDecimal,
} from '@modules/trips/helpers';
import type { Trip } from '@modules/trips/trips.model';
import type { Types } from 'mongoose';

/** A trip the client started for an insurer, with the incidents that weren't dismissed. */
export type AssessmentTrip = Pick<
  Trip,
  | 'assessment'
  | 'status'
  | 'startedAt'
  | 'stoppedAt'
  | 'durationSeconds'
  | 'distanceKm'
  | 'averageSpeedKmh'
  | 'topSpeedKmh'
  | 'score'
> & { _id: Types.ObjectId; incidents: { type: IncidentType; points: number }[] };

const STEADY_UP_TO = 6; // standard deviation of the trip scores
const VARIABLE_UP_TO = 12;
const NIGHT_STARTS_AT = 20;
const NIGHT_ENDS_AT = 6;

/** Every finished trip counts, however it went, unless it was too short or couldn't be scored. */
export function tripState(trip: AssessmentTrip, { minTripKm }: AssessmentRequirements) {
  if (trip.status === TripStatus.FAILED) return 'FAILED';
  if (trip.status !== TripStatus.COMPLETED) return 'RECORDING';
  if ((trip.distanceKm ?? 0) < minTripKm) return 'TOO_SHORT';
  return trip.score === null ? 'FAILED' : 'COUNTED';
}

export const countedTrips = (trips: AssessmentTrip[], requirements: AssessmentRequirements): AssessmentTrip[] =>
  trips.filter((trip) => tripState(trip, requirements) === 'COUNTED');

/** The web app's AssessmentTripDto. */
export const toTripSummary = (trip: AssessmentTrip, index: number, requirements: AssessmentRequirements) => ({
  _id: trip._id.toString(),
  number: index + 1,
  state: tripState(trip, requirements),
  startedAt: trip.startedAt.toISOString(),
  night: isNight(trip.startedAt),
  durationSec: trip.durationSeconds ?? 0,
  distanceKm: trip.distanceKm ?? 0,
  avgSpeedKmh: trip.averageSpeedKmh ?? 0,
  maxSpeedKmh: trip.topSpeedKmh ?? 0,
  score: trip.score,
});

/**
 * What the insurer reads before deciding, from the counted trips. The score is their average. Each trip's lost points
 * are shared among its incident types, so the factors add up to 100 minus the score.
 */
export function buildAssessmentReport(trips: AssessmentTrip[]) {
  const distanceKm = trips.reduce((sum, trip) => sum + (trip.distanceKm ?? 0), 0);
  const hours = trips.reduce((sum, trip) => sum + (trip.durationSeconds ?? 0), 0) / 3600;
  const incidents = trips.flatMap((trip) => trip.incidents);
  const per100Km = (count: number) => (distanceKm > 0 ? roundToOneDecimal((count / distanceKm) * 100) : 0);
  const scores = trips.map((trip) => trip.score ?? 0);
  const mean = average(scores);
  const score = roundToOneDecimal(mean);
  const scoreSpread = roundToOneDecimal(Math.sqrt(average(scores.map((value) => (value - mean) ** 2))));
  const nightTrips = trips.filter((trip) => isNight(trip.startedAt)).length;

  const factors = Object.values(IncidentType).map((type) => {
    const count = incidents.filter((incident) => incident.type === type).length;
    const lost = trips.reduce((sum, trip) => sum + pointsLostTo(type, trip), 0);
    return { type, count, per100Km: per100Km(count), pointsLost: roundToOneDecimal(lost / trips.length) };
  });
  return {
    score,
    riskLevel: riskForScore(score),
    lowRiskMin: LOW_RISK_MIN_SCORE,
    mediumRiskMin: MEDIUM_RISK_MIN_SCORE,
    pointsLost: roundToOneDecimal(100 - mean),
    factors: factors.sort((a, b) => b.pointsLost - a.pointsLost || b.count - a.count),
    eventsPer100Km: per100Km(incidents.length),
    distanceKm: roundToOneDecimal(distanceKm),
    avgSpeedKmh: hours > 0 ? roundToOneDecimal(distanceKm / hours) : 0,
    dayTrips: trips.length - nightTrips,
    nightTrips,
    tripScores: trips.map((trip) => ({
      value: trip.score ?? 0,
      computedAt: trip.startedAt.toISOString(),
      tripId: trip._id.toString(),
    })),
    scoreSpread,
    consistency: scoreSpread <= STEADY_UP_TO ? 'STEADY' : scoreSpread <= VARIABLE_UP_TO ? 'VARIABLE' : 'ERRATIC',
  };
}

function pointsLostTo(type: IncidentType, { incidents, score }: AssessmentTrip): number {
  const all = incidents.reduce((sum, { points }) => sum + points, 0);
  const ofType = incidents.filter((incident) => incident.type === type).reduce((sum, { points }) => sum + points, 0);
  return all > 0 ? (ofType / all) * (100 - (score ?? 100)) : 0;
}

function isNight(at: Date): boolean {
  const hour = Number(at.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }));
  return hour >= NIGHT_STARTS_AT || hour < NIGHT_ENDS_AT;
}
