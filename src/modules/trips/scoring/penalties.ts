import { IncidentCategory, IncidentType, type IncidentSeverity } from '@common/enums';
import { INCIDENT_CATEGORY } from '@modules/incidents/incident-category';
import { roundToOneDecimal } from '../helpers/trip-scoring';

/** SRS §8.2: how much a type of incident weighs. */
export const RISK_WEIGHTS: Record<IncidentType, number> = {
  [IncidentType.HARSH_ACCELERATION]: 1.5,
  [IncidentType.HARSH_BRAKING]: 2,
  [IncidentType.SPEEDING]: 2,
  [IncidentType.POOR_LATERAL_CONTROL]: 1.5,
  [IncidentType.UNSAFE_FOLLOWING_DISTANCE]: 2.5,
  [IncidentType.DISTRACTION]: 3,
  [IncidentType.PHONE_USAGE]: 4,
  [IncidentType.DROWSINESS]: 4,
  [IncidentType.EYE_CLOSURE]: 5,
};
/** The others are over in a moment, so their duration doesn't count. */
const INSTANT = [IncidentType.HARSH_ACCELERATION, IncidentType.HARSH_BRAKING, IncidentType.POOR_LATERAL_CONTROL];

export const FREQUENCY_STEP = 0.5;
export const FREQUENCY_WINDOW_MS = 5 * 60_000;
export const DURATION_UNIT_MS = 10_000;
export const MAX_DURATION_FACTOR = 3;
export const CORRELATION_FACTOR = 1.5;
export const CORRELATION_WINDOW_MS = 3000;

export type ScorableIncident = {
  type: IncidentType;
  startedAt: number; // milliseconds
  durationMs: number;
  severity: IncidentSeverity;
  verified: boolean;
};
export type PenaltyFactors = {
  risk: number;
  frequency: number;
  duration: number;
  severity: number;
  correlation: number;
};
export type Penalty = { factors: PenaltyFactors; points: number };

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * The points each incident of one trip costs (SRS §8.2): risk × frequency × duration × severity × correlation.
 * Same order as the input. An incident without a second measurement costs nothing (FR-DAC-05).
 * The web app has the same formula in core/domain/scoring.service.ts: keep them equal.
 */
export function penalties(incidents: ScorableIncident[]): Penalty[] {
  const states = incidents.filter(({ type, verified }) => verified && isDriverState(type));

  return incidents.map((incident, index) => {
    const { type, startedAt, durationMs, severity, verified } = incident;
    const endedAt = startedAt + durationMs;
    // The same type again within 5 minutes costs more
    const repeats = incidents.filter(
      (other, i) =>
        other.verified &&
        other.type === type &&
        other.startedAt >= startedAt - FREQUENCY_WINDOW_MS &&
        (other.startedAt < startedAt || (other.startedAt === startedAt && i < index)),
    ).length;
    // Risky driving while the driver was distracted or tired costs more
    const correlated =
      !isDriverState(type) &&
      states.some(
        (state) =>
          state.startedAt <= endedAt + CORRELATION_WINDOW_MS &&
          state.startedAt + state.durationMs >= startedAt - CORRELATION_WINDOW_MS,
      );

    const factors = {
      risk: RISK_WEIGHTS[type],
      frequency: 1 + FREQUENCY_STEP * repeats,
      duration: INSTANT.includes(type) ? 1 : round2(Math.min(MAX_DURATION_FACTOR, 1 + durationMs / DURATION_UNIT_MS)),
      severity,
      correlation: correlated ? CORRELATION_FACTOR : 1,
    };
    const points = factors.risk * factors.frequency * factors.duration * factors.severity * factors.correlation;
    return { factors, points: verified ? round2(points) : 0 };
  });
}

/** SRS §8.1: 100 minus all points, never below 0. */
export const scoreAfter = (points: number[]): number =>
  roundToOneDecimal(Math.max(0, 100 - points.reduce((sum, each) => sum + each, 0)));

const isDriverState = (type: IncidentType) => INCIDENT_CATEGORY[type] === IncidentCategory.DRIVER_STATE;
