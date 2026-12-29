import { IncidentType } from '@common/enums';
import { egyptDay } from '@common/types';
import type { FleetPolicy } from '@modules/organizations/fleet-policy';
import { roundToOneDecimal } from '@modules/trips/helpers';
import type { DrivenTrip } from './analytics.repository';

type NameOf = (id: { toString(): string }) => { _id: string; name: string };

const DROWSY = [IncidentType.DROWSINESS, IncidentType.EYE_CLOSURE];
const MAX_PATTERNS = 12;
const NIGHT_STARTS_AT = 22;
const NIGHT_ENDS_AT = 6;

export const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);
export const km = (trips: DrivenTrip[]): number => sum(trips.map((trip) => trip.distanceKm));
export const seconds = (trips: DrivenTrip[]): number => sum(trips.map((trip) => trip.durationSeconds));
export const incidents = (trips: DrivenTrip[]): number => sum(trips.map((trip) => trip.types.length));
export const per100Km = (count: number, distanceKm: number): number | null =>
  distanceKm > 0 ? roundToOneDecimal((count / distanceKm) * 100) : null;
export const metres = (distanceKm: number): number => Math.round(distanceKm * 1000);

export function countTypes(trips: DrivenTrip[]): Partial<Record<IncidentType, number>> {
  const counts: Partial<Record<IncidentType, number>> = {};
  for (const type of trips.flatMap((trip) => trip.types)) counts[type] = (counts[type] ?? 0) + 1;
  return counts;
}

export function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
}

/** Trips and days of driving past the company's limits, newest first, with the signs of tiredness in them. */
export function fatigue(trips: DrivenTrip[], policy: FleetPolicy, nameOf: NameOf) {
  const row = (kind: 'CONTINUOUS' | 'DAILY', driven: DrivenTrip[], limitMin: number) => ({
    driver: nameOf(driven[0].driver),
    date: egyptDay(driven[0].startedAt),
    kind,
    drivingSec: seconds(driven),
    limitSec: limitMin * 60,
    drowsyEvents: driven.flatMap((trip) => trip.types).filter((type) => DROWSY.includes(type)).length,
    tripId: kind === 'CONTINUOUS' ? driven[0]._id.toString() : null,
  });
  const days = groupBy(trips, (trip) => `${trip.driver.toString()} ${egyptDay(trip.startedAt)}`);
  return [
    ...trips.map((trip) => row('CONTINUOUS', [trip], policy.continuousDrivingLimitMin)),
    ...[...days.values()].map((day) => row('DAILY', day, policy.dailyDrivingLimitMin)),
  ]
    .filter(({ drivingSec, limitSec }) => drivingSec > limitSec)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Incident types that happen more on one vehicle than in the whole fleet; with several drivers, look at the vehicle. */
export function vehiclePatterns(trips: DrivenTrip[]) {
  const byVehicle = groupBy(
    trips.filter((trip) => trip.vehicleId),
    (trip) => trip.vehicleId!.toString(),
  );
  const fleetKm = km(trips);
  const countOf = (some: DrivenTrip[], type: IncidentType) =>
    some.flatMap((trip) => trip.types).filter((each) => each === type).length;

  return Object.values(IncidentType)
    .flatMap((type) => {
      const fleetRate = per100Km(countOf(trips, type), fleetKm) ?? 0;
      return [...byVehicle].flatMap(([vehicleId, driven]) => {
        const count = countOf(driven, type);
        const rate = per100Km(count, km(driven));
        if (rate === null || count < 2 || rate <= fleetRate) return [];
        const withIt = driven.filter((trip) => trip.types.includes(type));
        const drivers = new Set(withIt.map((trip) => trip.driver.toString())).size;
        return {
          vehicle: { _id: vehicleId, label: driven[0].vehicle },
          eventType: type,
          per100Km: rate,
          fleetPer100Km: fleetRate,
          drivers,
          highlighted: drivers >= 2 && rate >= fleetRate * 1.5,
        };
      });
    })
    .sort(
      (a, b) =>
        Number(b.highlighted) - Number(a.highlighted) ||
        b.per100Km / (b.fleetPer100Km || 1) - a.per100Km / (a.fleetPer100Km || 1),
    )
    .slice(0, MAX_PATTERNS);
}

/** Incidents per 100 km with and without a load, by day and night, and per cargo category. */
export function drivingContext(trips: DrivenTrip[]) {
  const row = (context: string, some: DrivenTrip[], cargoCategory: string | null = null) => ({
    context,
    cargoCategory,
    trips: some.length,
    distanceM: metres(km(some)),
    per100Km: per100Km(incidents(some), km(some)),
  });
  const declared = trips.filter((trip) => trip.declaration);
  const cargo = groupBy(
    declared.filter((trip) => trip.declaration!.cargoCategory),
    (trip) => trip.declaration!.cargoCategory!,
  );
  return [
    row(
      'LOADED',
      declared.filter((trip) => trip.declaration!.loaded),
    ),
    row(
      'EMPTY',
      declared.filter((trip) => !trip.declaration!.loaded),
    ),
    row(
      'HAZMAT',
      declared.filter((trip) => trip.declaration!.hazmat),
    ),
    row(
      'DAY',
      trips.filter((trip) => !isNight(trip.startedAt)),
    ),
    row(
      'NIGHT',
      trips.filter((trip) => isNight(trip.startedAt)),
    ),
    ...[...cargo].sort(([a], [b]) => a.localeCompare(b)).map(([category, some]) => row('CARGO', some, category)),
  ].filter((each) => each.trips > 0);
}

function isNight(at: Date): boolean {
  const hour = Number(at.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }));
  return hour >= NIGHT_STARTS_AT || hour < NIGHT_ENDS_AT;
}
