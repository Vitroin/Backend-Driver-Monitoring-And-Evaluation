import { AlertMode, IncidentType, ReviewStatus, TripOrigin, TripStatus } from '@common/enums';
import { INCIDENT_CATEGORY } from '@modules/incidents/incident-category';
import type { OrganizationSettings } from '@modules/organizations/organization.model';
import {
  average,
  longTermScore,
  MEDIUM_RISK_MIN_SCORE,
  riskForScore,
  roundToOneDecimal,
} from '../helpers/trip-scoring';
import type { EventRow, NamedUser, ScoredTripRow, TripRow } from './trips-web.repository';

const METERS_PER_KM = 1000;
const TREND_TRIPS = 3;
const RECENT_SCORES = 10;
const DROWSY_TYPES = [IncidentType.DROWSINESS, IncidentType.EYE_CLOSURE];

export const userRef = (id: { toString(): string }, user?: NamedUser) => ({
  _id: id.toString(),
  name: user?.fullName ?? '—',
});

/** The web app's TripDto. */
export function toTripDto(trip: TripRow, settings: OrganizationSettings) {
  // Cancelled trips never started either
  const planned = trip.status === TripStatus.PLANNED || trip.status === TripStatus.CANCELLED;
  const eventCounts = Object.fromEntries(trip.counts.map(({ type, count }) => [type, count]));
  const endedAt =
    planned || trip.durationSeconds === null
      ? (trip.stoppedAt?.toISOString() ?? null)
      : new Date(trip.startedAt.getTime() + trip.durationSeconds * 1000).toISOString();
  return {
    _id: trip._id.toString(),
    organizationId: trip.organization!.toString(),
    driver: userRef(trip.driver, trip.driverUser),
    vehicle: { _id: trip.vehicleId?.toString() ?? '', label: trip.vehicle },
    device: { _id: '', serial: '—' }, // trips don't store which device recorded them
    status: trip.status,
    // The web app dates a planned trip by this
    createdAt: (planned ? trip.startedAt : trip.createdAt).toISOString(),
    startedAt: planned ? null : trip.startedAt.toISOString(),
    endedAt,
    settings: {
      speedLimitKmh: trip.speedLimitKmh ?? settings.speedLimitKmh,
      alertMode: trip.alertMode ?? AlertMode.STANDARD,
      passThreshold: settings.passThreshold,
    },
    metrics: {
      durationSec: trip.durationSeconds ?? 0,
      distanceM: Math.round((trip.distanceKm ?? 0) * METERS_PER_KM),
      avgSpeedKmh: trip.averageSpeedKmh ?? 0,
      maxSpeedKmh: trip.topSpeedKmh ?? 0,
    },
    score:
      typeof trip.score === 'number'
        ? { value: trip.score, riskLevel: riskForScore(trip.score), behavior: behaviorOf(trip.score, eventCounts) }
        : null,
    eventCounts,
    failureReason: trip.status === TripStatus.FAILED ? 'failures.unknown' : null,
    modelVersion: trip.detection?.parametersVersion ?? '—',
    scoringConfigVersion: 1,
    decision: trip.decision
      ? {
          result: trip.decision.result.toUpperCase(),
          notes: trip.decision.notes,
          evaluator: userRef(trip.decision.evaluator, trip.evaluatorUser),
          decidedAt: trip.decision.decidedAt.toISOString(),
        }
      : null,
    origin: trip.origin ?? TripOrigin.ASSIGNED,
    driverConfirmed: true, // the driver's own phone records every trip
    declaration: trip.declaration ?? null,
    declarationConfirmed: trip.declarationConfirmed ?? true,
    declaredBy: trip.declaredBy ? userRef(trip.declaredBy, trip.declaredByUser) : null,
    declaredAt: trip.declaredAt?.toISOString() ?? null,
    flags: trip.flags ?? [],
  };
}

function behaviorOf(score: number, counts: Record<string, number>) {
  if (DROWSY_TYPES.some((type) => counts[type] > 0)) return 'DROWSY';
  return score < MEDIUM_RISK_MIN_SCORE ? 'RISKY' : 'NORMAL';
}

/** The web app's DrivingEventDto. `null` is what this API didn't record. */
export function toEventDto(event: EventRow) {
  const { review, dispute, location, penalty } = event;
  const reviewer = review.reviewer ? userRef(review.reviewer, event.reviewerUser) : null;
  const reviewedAt = review.reviewedAt?.toISOString() ?? null;
  const settled = dispute && !dispute.open;
  return {
    _id: event._id.toString(),
    tripId: event.trip.toString(),
    driver: userRef(event.driver, event.driverUser),
    type: event.type,
    category: INCIDENT_CATEGORY[event.type],
    startedAt: event.occurredAt.toISOString(),
    endedAt: new Date(event.occurredAt.getTime() + (event.durationMs ?? 0)).toISOString(),
    offsetMs: event.tripStartedAt ? Math.max(0, event.occurredAt.getTime() - event.tripStartedAt.getTime()) : 0,
    location: location && { type: 'Point', coordinates: [location.longitude, location.latitude] },
    severity: event.severity,
    confidence: null,
    verified: event.verified ?? true,
    roadInduced: false,
    sources: [],
    correlated: (penalty?.correlation ?? 1) > 1,
    factors: {
      risk: penalty?.risk ?? 1,
      frequency: penalty?.frequency ?? 1,
      duration: penalty?.duration ?? 1,
      severity: penalty?.severity ?? 1,
      correlation: penalty?.correlation ?? 1,
    },
    penalty: event.pointsDeducted,
    review: { status: review.status, reviewer, comment: review.comment, reviewedAt },
    clipUrl: event.clipUrl,
    dispute: dispute
      ? {
          comment: dispute.comment,
          raisedAt: dispute.disputedAt.toISOString(),
          decision: settled ? (review.status === ReviewStatus.FALSE_POSITIVE ? 'DISMISSED' : 'UPHELD') : null,
          reply: dispute.reply,
          decidedBy: settled ? reviewer : null,
          decidedAt: settled ? reviewedAt : null,
        }
      : null,
  };
}

/** A driver's figures over their completed trips, which must be newest first. */
export function summarizeTrips(trips: ScoredTripRow[]) {
  const scores = trips.map((trip) => trip.score);
  const longTerm = longTermScore(trips);
  const before = scores.slice(TREND_TRIPS, TREND_TRIPS * 2);
  return {
    longTermScore: longTerm,
    riskLevel: longTerm === null ? null : riskForScore(longTerm),
    tripCount: trips.length,
    totalDistanceM: Math.round(trips.reduce((sum, trip) => sum + (trip.distanceKm ?? 0), 0) * METERS_PER_KM),
    totalDurationSec: trips.reduce((sum, trip) => sum + (trip.durationSeconds ?? 0), 0),
    trendDelta: before.length ? roundToOneDecimal(average(scores.slice(0, TREND_TRIPS)) - average(before)) : null,
    lastTripAt: trips[0]?.startedAt.toISOString() ?? null,
    recentScores: scores.slice(0, RECENT_SCORES).reverse(),
  };
}
export type DriverFigures = ReturnType<typeof summarizeTrips>;
