import { IncidentSeverity, IncidentType, TripRisk } from '@common/enums';
import { riskForScore } from '../helpers/trip-scoring';
import { penalties, scoreAfter, type ScorableIncident } from './penalties';

const incident = (fields: Partial<ScorableIncident>): ScorableIncident => ({
  type: IncidentType.HARSH_BRAKING,
  startedAt: 0,
  durationMs: 1000,
  severity: IncidentSeverity.MEDIUM,
  verified: true,
  ...fields,
});
const pointsOf = (incidents: ScorableIncident[]) => penalties(incidents).map(({ points }) => points);

describe('penalties', () => {
  it('reproduces the worked example of SRS §8.6: 80.6, medium risk', () => {
    const points = pointsOf([
      incident({ startedAt: 30_000 }),
      incident({ type: IncidentType.PHONE_USAGE, startedAt: 60_000, durationMs: 6000, severity: IncidentSeverity.LOW }),
      incident({ startedAt: 63_000 }),
    ]);
    expect(points).toEqual([4, 6.4, 9]);
    expect(scoreAfter(points)).toBe(80.6);
    expect(riskForScore(80.6)).toBe(TripRisk.MEDIUM);
  });

  it('charges nothing for an unverified incident, which also makes no other one dearer', () => {
    expect(pointsOf([incident({ verified: false }), incident({ startedAt: 10_000 })])).toEqual([0, 4]);
  });

  it('counts repeats of the same type within 5 minutes only', () => {
    const at = (minutes: number, type = IncidentType.HARSH_BRAKING) => incident({ startedAt: minutes * 60_000, type });
    expect(pointsOf([at(0), at(1), at(2, IncidentType.HARSH_ACCELERATION), at(7)])).toEqual([4, 6, 3, 4]);
  });

  it('charges speeding by how long it lasted, up to three times', () => {
    const speeding = (durationMs: number, startedAt: number) =>
      incident({ type: IncidentType.SPEEDING, severity: IncidentSeverity.LOW, durationMs, startedAt });
    expect(pointsOf([speeding(5000, 0), speeding(120_000, 600_000)])).toEqual([3, 6]);
  });

  it('never goes below 0', () => {
    expect(scoreAfter([60, 70])).toBe(0);
    expect(scoreAfter([])).toBe(100);
  });
});
