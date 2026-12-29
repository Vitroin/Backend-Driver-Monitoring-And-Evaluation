import { IncidentType } from '@common/enums';
import { buildReport } from './trip-report';
import { chartSignals } from './trip-signals';

const { HARSH_BRAKING, SPEEDING, DROWSINESS } = IncidentType;

describe('buildReport', () => {
  const event = (type: IncidentType, penalty: number, correlated = false) => ({ type, penalty, correlated }) as never;
  const earlier = (score: number, ...types: IncidentType[]) => ({ score, types });

  it('adds up the points per type and leaves out what doesn’t count', () => {
    const { breakdown, topEvents, feedback } = buildReport(80, [event(SPEEDING, 2), event(HARSH_BRAKING, 9), event(SPEEDING, 3), event(DROWSINESS, 0)], []);
    expect(breakdown).toEqual([
      { type: HARSH_BRAKING, count: 1, penalty: 9 },
      { type: SPEEDING, count: 2, penalty: 5 },
    ]);
    expect(topEvents).toHaveLength(3);
    expect(feedback.improvements[0]).toEqual({ key: 'feedback.improve.HARSH_BRAKING', params: { count: 1, points: 9 } });
  });

  it('praises only what was checked', () => {
    const keys = (evaluated?: IncidentType[]) => buildReport(70, [], [], evaluated).feedback.strengths.map(({ key }) => key);
    expect(keys([HARSH_BRAKING])).toEqual(['feedback.strength.smoothBraking']);
    expect(keys([])).toEqual([]);
  });

  it('compares with the trips before and points out what keeps happening', () => {
    const trips = [earlier(70, SPEEDING), earlier(60, SPEEDING), earlier(80, SPEEDING, HARSH_BRAKING)];
    const { trend, feedback } = buildReport(90, [], trips);
    expect(trend).toEqual({ previousAverage: 70, delta: 20, recentScores: [80, 60, 70] });
    expect(feedback.recommendations).toEqual([
      { key: 'feedback.recommend.SPEEDING', params: { trips: 3, total: 3 } },
      { key: 'feedback.recommend.keepGoing', params: { delta: 20 } },
    ]);
  });

  it('has nothing to compare a first trip with', () => {
    expect(buildReport(90, [], []).trend).toEqual({ previousAverage: null, delta: null, recentScores: [] });
  });
});

describe('chartSignals', () => {
  const start = new Date(1_000_000);
  const sample = (second: number, speedKmh: number | null, extra = {}) => ({
    recordedAt: start.getTime() + second * 1000,
    speedKmh,
    accelXMs2: 3,
    steeringDeg: null,
    headwayM: null,
    wheelRpm: null,
    brakeOn: null,
    ...extra,
  });
  const signals = (...samples: ReturnType<typeof sample>[]) =>
    chartSignals('trip', start, (async function* () { yield { samples }; })());

  it('takes a phone’s braking from the speed, because it doesn’t know which way is forward', async () => {
    const { offsetsSec, channels } = await signals(sample(0, 36), sample(1, 18), sample(1.5, 10), sample(2, null));
    expect(offsetsSec).toEqual([0, 1, 2]);
    expect(channels.speedKmh).toEqual([36, 18, 18]);
    expect(channels.longitudinalAccelMps2).toEqual([0, -5, 0]);
  });

  it('uses the car’s own sensor when there is one', async () => {
    const { channels } = await signals(sample(0, 36, { steeringDeg: 5 }), sample(1, 36, { steeringDeg: 6 }));
    expect(channels.longitudinalAccelMps2).toEqual([3, 3]);
    expect(channels.steeringDeg).toEqual([5, 6]);
  });

  it('thins out a long trip', async () => {
    const { offsetsSec, channels } = await signals(...Array.from({ length: 4000 }, (_, i) => sample(i, 50)));
    expect(offsetsSec.length).toBeLessThanOrEqual(1500);
    expect(channels.speedKmh).toHaveLength(offsetsSec.length);
  });
});
