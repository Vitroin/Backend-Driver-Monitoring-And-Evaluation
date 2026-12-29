import { IncidentType, TripStatus } from '@common/enums';
import { Types } from 'mongoose';
import { type AssessmentTrip, buildAssessmentReport, countedTrips, tripState } from './assessment-trips';

describe('assessment trips', () => {
  const requirements = { requiredTrips: 3, minTripKm: 5 };
  const trip = (fields: Partial<AssessmentTrip> = {}): AssessmentTrip => ({
    _id: new Types.ObjectId(),
    assessment: null,
    status: TripStatus.COMPLETED,
    startedAt: new Date('2026-06-15T10:00:00Z'),
    stoppedAt: null,
    durationSeconds: 1800,
    distanceKm: 20,
    averageSpeedKmh: 40,
    topSpeedKmh: 60,
    score: 90,
    incidents: [],
    ...fields,
  });

  it.each([
    [{}, 'COUNTED'],
    [{ score: 0 }, 'COUNTED'], // however badly it went
    [{ distanceKm: 4.9 }, 'TOO_SHORT'],
    [{ score: null }, 'FAILED'],
    [{ status: TripStatus.FAILED }, 'FAILED'],
    [{ status: TripStatus.UPLOADING, distanceKm: null }, 'RECORDING'],
  ])('%j is %s', (fields, state) => {
    expect(tripState(trip(fields), requirements)).toBe(state);
  });

  it('counts only the valid ones', () => {
    expect(countedTrips([trip(), trip({ distanceKm: 1 })], requirements)).toHaveLength(1);
  });

  it('explains the score: the lost points of all types add up to 100 minus the score', () => {
    const report = buildAssessmentReport([
      trip({ score: 70, incidents: [{ type: IncidentType.SPEEDING, points: 20 }, { type: IncidentType.PHONE_USAGE, points: 10 }] }),
      // Lost 150 points, but a trip can't lose more than 100
      trip({ score: 0, incidents: [{ type: IncidentType.SPEEDING, points: 150 }], startedAt: new Date('2026-06-15T19:00:00Z') }),
    ]);
    expect(report).toMatchObject({ score: 35, pointsLost: 65, riskLevel: 'high', dayTrips: 1, nightTrips: 1, consistency: 'ERRATIC' });
    expect(report.factors.slice(0, 2)).toEqual([
      { type: IncidentType.SPEEDING, count: 2, per100Km: 5, pointsLost: 60 },
      { type: IncidentType.PHONE_USAGE, count: 1, per100Km: 2.5, pointsLost: 5 },
    ]);
  });
});
