import type { TelemetrySampleDto } from '../ingestion/dtos';

const MAX_POINTS = 1500;
const SPEED_WINDOW_MS = 2000; // GPS speed is too rough to compare neighbouring readings

type Sample = Pick<
  TelemetrySampleDto,
  'recordedAt' | 'speedKmh' | 'accelXMs2' | 'steeringDeg' | 'headwayM' | 'wheelRpm' | 'brakeOn'
>;

/** Only the unit in the car measures these. Without any of them the readings come from a phone. */
export const isCarReading = ({ steeringDeg, wheelRpm, brakeOn }: Sample): boolean =>
  steeringDeg !== null || wheelRpm !== null || brakeOn !== null;

/**
 * The trip's readings thinned out for the charts: one per second, and fewer on long trips.
 * A phone doesn't know how it lies in the car, so its acceleration along the road comes from the changes in speed.
 */
export async function chartSignals(tripId: string, startedAt: Date, batches: AsyncIterable<{ samples: Sample[] }>) {
  const bySecond = new Map<number, Sample>();
  let fromCar = false;
  for await (const { samples } of batches) {
    for (const sample of samples) {
      fromCar ||= isCarReading(sample);
      const second = Math.floor((sample.recordedAt - startedAt.getTime()) / 1000);
      const kept = bySecond.get(second);
      if (second >= 0 && (!kept || (kept.speedKmh === null && sample.speedKmh !== null))) bySecond.set(second, sample);
    }
  }
  const all = [...bySecond].sort(([a], [b]) => a - b);
  const step = Math.max(1, Math.ceil(all.length / MAX_POINTS));
  const accelerations = all.map(([, sample], i) => (fromCar ? (sample.accelXMs2 ?? 0) : speedChange(all, i)));
  const kept = all.map((entry, i) => ({ entry, acceleration: accelerations[i] })).filter((_, i) => i % step === 0);

  let speed = 0; // the last known one, for a second without a reading
  return {
    tripId,
    offsetsSec: kept.map(({ entry: [second] }) => second),
    channels: {
      speedKmh: kept.map(({ entry: [, sample] }) => (speed = sample.speedKmh ?? speed)),
      longitudinalAccelMps2: kept.map(({ acceleration }) => Math.round(acceleration * 100) / 100),
      steeringDeg: kept.map(({ entry: [, sample] }) => sample.steeringDeg ?? 0),
      headwayM: kept.map(({ entry: [, sample] }) => sample.headwayM),
    },
  };
}

/** In m/s², between the readings around this one. */
function speedChange(all: [number, Sample][], index: number): number {
  const [, here] = all[index];
  const before = all
    .slice(Math.max(0, index - 3), index)
    .find(([, sample]) => sample.speedKmh !== null && here.recordedAt - sample.recordedAt <= SPEED_WINDOW_MS)?.[1];
  if (!before || here.speedKmh === null) return 0;
  return (here.speedKmh - before.speedKmh!) / 3.6 / ((here.recordedAt - before.recordedAt) / 1000);
}
