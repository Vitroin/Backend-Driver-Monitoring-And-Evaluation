import { IncidentType } from '@common/enums';
import { average, LOW_RISK_MIN_SCORE, roundToOneDecimal } from '../helpers/trip-scoring';
import type { toEventDto } from './trips-web.mapper';

type EventDto = ReturnType<typeof toEventDto>;
type EarlierTrip = { score: number | null; types: IncidentType[] };
export type FeedbackItem = { key: string; params?: Record<string, string | number> };

const MAX_ITEMS = 4;
const TOP_EVENTS = 3;
const RECURRING_TRIPS = 3; // a type in this many of the last trips is worth a recommendation
const WORTH_PRAISING = 2; // points above the recent average

/** The web app's names for the incident types, used in its translation keys. */
export const WEB_EVENT_TYPE: Record<IncidentType, string> = {
  [IncidentType.HARSH_BRAKING]: 'HARSH_BRAKING',
  [IncidentType.HARSH_ACCELERATION]: 'HARSH_ACCELERATION',
  [IncidentType.SPEEDING]: 'SPEEDING',
  [IncidentType.POOR_LATERAL_CONTROL]: 'POOR_LATERAL_CONTROL',
  [IncidentType.UNSAFE_FOLLOWING_DISTANCE]: 'UNSAFE_HEADWAY',
  [IncidentType.DISTRACTION]: 'DISTRACTION',
  [IncidentType.PHONE_USAGE]: 'PHONE_USAGE',
  [IncidentType.DROWSINESS]: 'DROWSINESS',
  [IncidentType.EYE_CLOSURE]: 'EYE_CLOSURE',
};
// Only what was checked can be praised, so nobody is praised for something no sensor looked at
const PRAISE: [IncidentType, string][] = [
  [IncidentType.HARSH_BRAKING, 'smoothBraking'],
  [IncidentType.HARSH_ACCELERATION, 'smoothAcceleration'],
  [IncidentType.SPEEDING, 'speedDiscipline'],
  [IncidentType.UNSAFE_FOLLOWING_DISTANCE, 'safeDistance'],
  [IncidentType.POOR_LATERAL_CONTROL, 'steadySteering'],
];
const DRIVER_STATES = [
  IncidentType.DISTRACTION,
  IncidentType.PHONE_USAGE,
  IncidentType.DROWSINESS,
  IncidentType.EYE_CLOSURE,
];

/**
 * What the report says about one trip (SRS FR-RPT-02 to 04), as translation keys of the web app.
 * `earlier` has the driver's last trips before this one, newest first. The web app has the same rules in
 * core/domain/feedback.service.ts.
 */
export function buildReport(
  score: number,
  events: EventDto[],
  earlier: EarlierTrip[],
  evaluated: IncidentType[] = Object.values(IncidentType),
) {
  const counted = events.filter((event) => event.penalty > 0);
  const breakdown = pointsPerType(counted);
  const scores = earlier.flatMap((trip) => trip.score ?? []);
  const previousAverage = scores.length ? roundToOneDecimal(average(scores)) : null;
  return {
    breakdown,
    topEvents: [...counted].sort((a, b) => b.penalty - a.penalty).slice(0, TOP_EVENTS),
    feedback: {
      strengths: strengths(score, counted, evaluated),
      improvements: improvements(counted, breakdown),
      recommendations: recommendations(score, earlier, scores),
    },
    trend: {
      previousAverage,
      delta: previousAverage === null ? null : roundToOneDecimal(score - previousAverage),
      recentScores: [...scores].reverse(),
    },
  };
}

function pointsPerType(events: EventDto[]) {
  return Object.values(IncidentType)
    .map((type) => {
      const ofType = events.filter((event) => event.type === type);
      const penalty = roundToOneDecimal(ofType.reduce((sum, event) => sum + event.penalty, 0));
      return { type, count: ofType.length, penalty };
    })
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.penalty - a.penalty);
}

function strengths(score: number, events: EventDto[], evaluated: IncidentType[]): FeedbackItem[] {
  const happened = new Set(events.map((event) => event.type));
  const names = PRAISE.filter(([type]) => evaluated.includes(type) && !happened.has(type)).map(([, name]) => name);
  if (score >= LOW_RISK_MIN_SCORE) names.unshift('excellentScore');
  if (DRIVER_STATES.every((type) => evaluated.includes(type) && !happened.has(type))) names.push('fullAttention');
  return names.slice(0, MAX_ITEMS).map((name) => ({ key: `feedback.strength.${name}` }));
}

function improvements(events: EventDto[], breakdown: ReturnType<typeof pointsPerType>): FeedbackItem[] {
  const items: FeedbackItem[] = breakdown.map(({ type, count, penalty }) => ({
    key: `feedback.improve.${WEB_EVENT_TYPE[type]}`,
    params: { count, points: penalty },
  }));
  const correlated = events.filter((event) => event.correlated).length;
  if (correlated) items.unshift({ key: 'feedback.improve.correlated', params: { count: correlated } });
  return items;
}

function recommendations(score: number, earlier: EarlierTrip[], scores: number[]): FeedbackItem[] {
  const items: FeedbackItem[] = Object.values(IncidentType)
    .map((type) => ({ type, trips: earlier.filter((trip) => trip.types.includes(type)).length }))
    .filter(({ trips }) => trips >= RECURRING_TRIPS)
    .map(({ type, trips }) => ({
      key: `feedback.recommend.${WEB_EVENT_TYPE[type]}`,
      params: { trips, total: earlier.length },
    }));
  const delta = scores.length ? score - average(scores) : 0;
  if (delta > WORTH_PRAISING) items.push({ key: 'feedback.recommend.keepGoing', params: { delta: Math.round(delta) } });
  return items.slice(0, MAX_ITEMS);
}
