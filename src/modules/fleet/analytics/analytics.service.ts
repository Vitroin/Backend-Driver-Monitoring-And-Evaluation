import { TripRisk } from '@common/enums';
import { AccessService, scopeMatch, type Viewer } from '@modules/access';
import { DEFAULT_FLEET_POLICY } from '@modules/organizations/fleet-policy';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { average, roundToOneDecimal } from '@modules/trips/helpers';
import { TripsWebService } from '@modules/trips/web/trips-web.service';
import { UsersService } from '@modules/users/users.service';
import { VehiclesService } from '@modules/vehicles/vehicles.service';
import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { AnalyticsRepository, type DrivenTrip } from './analytics.repository';
import * as patterns from './patterns';

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_DAYS = 30;
const TREND_DAYS = 14;
const WEEKS = 11;
const IDLE_DAYS = 7;
const MIN_RANKED_KM = 100; // too little driving to compare drivers fairly
const MAX_HIGH_RISK = 5;
const MAX_RECENT_TRIPS = 10;

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

/** The fleet's figures, always over the trips of the drivers the viewer may see. */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly repository: AnalyticsRepository,
    private readonly accessService: AccessService,
    private readonly tripsWebService: TripsWebService,
    private readonly vehiclesService: VehiclesService,
    private readonly organizationsService: OrganizationsService,
    private readonly usersService: UsersService,
  ) {}

  async overview(viewer: Viewer, managerId?: string) {
    const scope = await this.accessService.resolveManagerScope(viewer, managerId);
    const [drivers, vehicles, trips] = await Promise.all([
      this.tripsWebService.listDriversIn(scope),
      this.vehiclesService.list(viewer.organization),
      this.repository.findDriven(scopeMatch(scope)),
    ]);
    const scores = drivers.flatMap((driver) => driver.longTermScore ?? []);
    const averageBetween = (from: number, to: number) =>
      averageScore(trips.filter(({ startedAt }) => startedAt >= daysAgo(from) && startedAt < daysAgo(to)));
    const [recent, before] = [averageBetween(TREND_DAYS, 0), averageBetween(TREND_DAYS * 2, TREND_DAYS)];
    return {
      counts: {
        drivers: drivers.length,
        vehicles: vehicles.filter((vehicle) => vehicle.fleet?.status !== 'RETIRED').length,
      },
      averageScore: scores.length ? roundToOneDecimal(average(scores)) : null,
      trendDelta: recent !== null && before !== null ? roundToOneDecimal(recent - before) : null,
      totalDistanceM: patterns.metres(patterns.km(trips)),
      highRiskDrivers: drivers
        .filter(({ riskLevel }) => riskLevel === TripRisk.HIGH || riskLevel === TripRisk.MEDIUM)
        .sort((a, b) => a.longTermScore! - b.longTermScore!)
        .slice(0, MAX_HIGH_RISK),
      scoreTrend: Array.from({ length: WEEKS }, (_, i) => WEEKS - i).flatMap((weeksAgo) => {
        const value = averageBetween(weeksAgo * 7, (weeksAgo - 1) * 7);
        return value === null ? [] : { value, computedAt: daysAgo((weeksAgo - 1) * 7).toISOString(), tripId: null };
      }),
      eventTotals: patterns.countTypes(trips.filter(({ startedAt }) => startedAt >= daysAgo(PERIOD_DAYS))),
    };
  }

  /** Safest first; then the ones with too little driving to rank. */
  async drivers(viewer: Viewer, managerId?: string) {
    const scope = await this.accessService.resolveManagerScope(viewer, managerId);
    const [drivers, trips] = await Promise.all([
      this.tripsWebService.listDriversIn(scope),
      this.repository.findDriven(scopeMatch(scope)),
    ]);
    const byDriver = patterns.groupBy(trips, (trip) => trip.driver.toString());
    return drivers
      .map((driver) => {
        const own = byDriver.get(driver._id) ?? [];
        const hours = patterns.seconds(own) / 3600;
        const count = patterns.incidents(own);
        return {
          driver,
          incidents: count,
          per100Km: patterns.per100Km(count, patterns.km(own)),
          perHour: hours > 0 ? roundToOneDecimal(count / hours) : null,
          ranked: patterns.km(own) >= MIN_RANKED_KM,
        };
      })
      .sort((a, b) => Number(b.ranked) - Number(a.ranked) || (a.per100Km ?? Infinity) - (b.per100Km ?? Infinity));
  }

  async vehicle(viewer: Viewer, vehicleId: Types.ObjectId) {
    const vehicle = await this.vehiclesService.get(viewer.organization, vehicleId); // 404 outside the fleet
    const match = { ...scopeMatch(await this.accessService.resolveScope(viewer)), vehicleId };
    const [trips, recentTrips, last] = await Promise.all([
      this.repository.findDriven(match),
      this.tripsWebService.findTrips(viewer, match, MAX_RECENT_TRIPS),
      this.repository.lastTrips(match),
    ]);
    const nameOf = await this.names(trips);
    return {
      vehicle,
      tripCount: trips.length,
      distanceM: patterns.metres(patterns.km(trips)),
      drivingSec: patterns.seconds(trips),
      lastTripAt: last.get(vehicle._id)?.toISOString() ?? null,
      incidentCounts: patterns.countTypes(trips),
      per100Km: patterns.per100Km(patterns.incidents(trips), patterns.km(trips)),
      drivers: [...patterns.groupBy(trips, (trip) => trip.driver.toString())]
        .map(([id, own]) => ({ driver: nameOf(id), trips: own.length }))
        .sort((a, b) => b.trips - a.trips),
      recentTrips,
    };
  }

  /** The last 30 days. */
  async insights(viewer: Viewer, managerId?: string) {
    const match = scopeMatch(await this.accessService.resolveManagerScope(viewer, managerId));
    const [trips, last, vehicles, { settings }] = await Promise.all([
      this.repository.findDriven(match, daysAgo(PERIOD_DAYS)),
      // Of any driver: a vehicle isn't idle because someone else's driver uses it
      this.repository.lastTrips({ organization: requireOrganization(viewer.organization) }),
      this.vehiclesService.list(viewer.organization),
      this.organizationsService.getById(requireOrganization(viewer.organization).toString()),
    ]);
    const byVehicle = patterns.groupBy(trips, (trip) => trip.vehicleId?.toString() ?? '');
    return {
      periodDays: PERIOD_DAYS,
      fatigue: patterns.fatigue(trips, settings.fleet ?? DEFAULT_FLEET_POLICY, await this.names(trips)),
      vehiclePatterns: patterns.vehiclePatterns(trips),
      context: patterns.drivingContext(trips),
      utilisation: vehicles
        .filter((vehicle) => vehicle.fleet?.status !== 'RETIRED')
        .map(({ _id, label }) => {
          const own = byVehicle.get(_id) ?? [];
          const lastTripAt = last.get(_id);
          return {
            vehicle: { _id, label },
            distanceM: patterns.metres(patterns.km(own)),
            drivingSec: patterns.seconds(own),
            trips: own.length,
            lastTripAt: lastTripAt?.toISOString() ?? null,
            idle: !lastTripAt || lastTripAt < daysAgo(IDLE_DAYS),
          };
        })
        .sort((a, b) => b.distanceM - a.distanceM),
    };
  }

  private async names(trips: DrivenTrip[]) {
    const ids = [...new Set(trips.map((trip) => trip.driver.toString()))].map((id) => new Types.ObjectId(id));
    const users = new Map((await this.usersService.findByIds(ids)).map((user) => [user.id as string, user.fullName]));
    return (id: { toString(): string }) => ({ _id: id.toString(), name: users.get(id.toString()) ?? '—' });
  }
}

function averageScore(trips: DrivenTrip[]): number | null {
  const scores = trips.flatMap((trip) => trip.score ?? []);
  return scores.length ? roundToOneDecimal(average(scores)) : null;
}
