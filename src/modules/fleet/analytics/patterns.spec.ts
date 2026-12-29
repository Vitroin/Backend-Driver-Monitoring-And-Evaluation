import { IncidentType } from '@common/enums';
import { DEFAULT_FLEET_POLICY } from '@modules/organizations/fleet-policy';
import { Types } from 'mongoose';
import type { DrivenTrip } from './analytics.repository';
import { drivingContext, fatigue, vehiclePatterns } from './patterns';

const { HARSH_BRAKING, DROWSINESS } = IncidentType;

describe('fleet patterns', () => {
  const [ana, omar] = [new Types.ObjectId(), new Types.ObjectId()];
  const [van, truck] = [new Types.ObjectId(), new Types.ObjectId()];
  const trip = (fields: Partial<DrivenTrip>): DrivenTrip => ({
    _id: new Types.ObjectId(),
    driver: ana,
    vehicle: 'Van',
    vehicleId: van,
    startedAt: new Date('2026-06-15T10:00:00Z'),
    declaration: null,
    score: 90,
    distanceKm: 100,
    durationSeconds: 3600,
    types: [],
    ...fields,
  });
  const nameOf = (id: { toString(): string }) => ({ _id: id.toString(), name: 'Ana' });

  it('finds long stretches and long days', () => {
    const long = trip({ durationSeconds: 5 * 3600, types: [DROWSINESS] });
    const found = fatigue([long, trip({ durationSeconds: 4.5 * 3600 })], DEFAULT_FLEET_POLICY, nameOf);
    expect(found.map(({ kind, drivingSec, drowsyEvents, tripId }) => [kind, drivingSec, drowsyEvents, tripId])).toEqual([
      ['CONTINUOUS', 18000, 1, long._id.toString()],
      ['DAILY', 34200, 1, null],
    ]);
    expect(fatigue([trip({})], DEFAULT_FLEET_POLICY, nameOf)).toEqual([]);
  });

  it('suspects the vehicle when several drivers have the same incident on it', () => {
    const brakes = [HARSH_BRAKING, HARSH_BRAKING];
    const trips = [
      trip({ types: brakes }),
      trip({ driver: omar, types: brakes }),
      ...Array.from({ length: 6 }, () => trip({ vehicleId: truck, vehicle: 'Truck' })),
    ];
    expect(vehiclePatterns(trips)).toEqual([
      {
        vehicle: { _id: van.toString(), label: 'Van' },
        eventType: HARSH_BRAKING,
        per100Km: 2,
        fleetPer100Km: 0.5,
        drivers: 2,
        highlighted: true,
      },
    ]);
  });

  it('compares loads and the time of day in Egypt, and leaves out what never happened', () => {
    const load = { loaded: true, cargoCategory: 'Fuel', hazmat: false, hazardClass: null, weightKg: null, reference: null, destination: null, notes: null };
    const rows = drivingContext([trip({ declaration: load, types: [HARSH_BRAKING] }), trip({ startedAt: new Date('2026-06-15T20:00:00Z') })]);
    expect(rows.map(({ context, cargoCategory, per100Km }) => [context, cargoCategory, per100Km])).toEqual([
      ['LOADED', null, 1],
      ['DAY', null, 1],
      ['NIGHT', null, 0],
      ['CARGO', 'Fuel', 1],
    ]);
  });
});
