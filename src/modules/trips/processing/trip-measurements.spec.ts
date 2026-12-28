import { TripMeasurer } from './trip-measurements';

const reading = (recordedAt: number, speedKmh: number | null, latitude: number | null = null) => ({
  recordedAt,
  speedKmh,
  latitude,
  longitude: latitude === null ? null : 31.24,
});
const measure = (readings: ReturnType<typeof reading>[]) => {
  const measurer = new TripMeasurer();
  readings.forEach((each) => measurer.add(each));
  return measurer.result();
};

describe('TripMeasurer', () => {
  it('measures a steady drive: 36 km/h for 10 minutes is 6 km', () => {
    const readings = Array.from({ length: 6001 }, (_, i) => reading(i * 100, 36));
    expect(measure(readings)).toEqual({ durationSeconds: 600, distanceKm: 6, averageSpeedKmh: 36, topSpeedKmh: 36 });
  });

  it('counts stops in the average speed', () => {
    const readings = Array.from({ length: 1201 }, (_, i) => reading(i * 1000, i <= 600 ? 60 : 0));
    expect(measure(readings)).toMatchObject({ distanceKm: 10.01, averageSpeedKmh: 30, topSpeedKmh: 60 });
  });

  it('bridges a gap with the straight line between the positions, not with the speed', () => {
    // 0.01° of latitude is 1.11 km
    const { distanceKm, durationSeconds } = measure([reading(0, 100, 30), reading(600_000, 100, 30.01)]);
    expect(distanceKm).toBe(1.11);
    expect(durationSeconds).toBe(600);
  });

  it('adds nothing for a gap without positions', () => {
    expect(measure([reading(0, 100), reading(600_000, 100)]).distanceKm).toBe(0);
  });

  it('ignores readings that came twice or out of order', () => {
    const once = [reading(0, 36), reading(1000, 36), reading(2000, 36)];
    expect(measure([...once, reading(1000, 90), reading(2000, 90)])).toEqual(measure(once));
  });

  it('leaves unknown what was never measured', () => {
    const unknown = { distanceKm: null, averageSpeedKmh: null, topSpeedKmh: null };
    expect(measure([])).toEqual({ durationSeconds: null, ...unknown });
    expect(measure([reading(0, null), reading(5000, null)])).toEqual({ durationSeconds: 5, ...unknown });
  });
});
