import { type IncidentType, UserRole } from '@common/enums';
import { notFound } from '@common/errors';
import { AccessService, type DriverScope, type Viewer } from '@modules/access';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { UsersService } from '@modules/users/users.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { roundToOneDecimal } from '../helpers';
import { TripsService } from '../trips.service';
import { TRIP_SORT_FIELDS, type EventsQueryDto, type TripsListQueryDto } from './trips-web.dto';
import { type DriverFigures, summarizeTrips, toEventDto, toTripDto } from './trips-web.mapper';
import { type EventRow, type ScoredTripRow, type TripRow, TripsWebRepository } from './trips-web.repository';

export type TripDto = ReturnType<typeof toTripDto>;
type DriverUser = { _id: Types.ObjectId; fullName: string; email: string };
type OrganizationName = { _id: Types.ObjectId; name: string };

/** The trips, events and driver figures of the web app's staff pages, in the shapes of its contract. */
@Injectable()
export class TripsWebService {
  constructor(
    private readonly repository: TripsWebRepository,
    private readonly tripsService: TripsService,
    private readonly incidentsService: IncidentsService,
    private readonly accessService: AccessService,
    private readonly organizationsService: OrganizationsService,
    private readonly usersService: UsersService,
  ) {}

  async listTrips(viewer: Viewer, query: TripsListQueryDto) {
    const { q, driverId, managerId, vehicleId, status, eventType, from, to, sort, page, limit } = query;
    const organization = requireOrganization(viewer.organization);
    const scope = await this.tripsService.listMatch(viewer, driverId, managerId);
    // Only added to the scope with $and, so no filter can widen what the viewer sees
    const filters = await Promise.all([
      scope,
      vehicleId ? { vehicleId: new Types.ObjectId(vehicleId) } : {},
      status ? { status } : {},
      from || to ? { startedAt: { ...(from && { $gte: from }), ...(to && { $lte: to }) } } : {},
      eventType ? this.withEventType(scope, eventType) : {},
      q ? this.repository.searchFilter(organization, q) : {},
    ]);
    const field = TRIP_SORT_FIELDS[sort.replace(/^-/, '') as keyof typeof TRIP_SORT_FIELDS];
    const { trips, total } = await this.repository.findTrips(
      { $and: filters },
      { field, direction: sort.startsWith('-') ? -1 : 1, page, limit },
    );
    return {
      data: await this.describe(organization, trips),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /** One trip the viewer may see; a 404 for any other. */
  async getTrip(viewer: Viewer, tripId: Types.ObjectId): Promise<TripDto> {
    const { organization } = await this.tripsService.findViewableTrip(viewer, tripId);
    return this.describeOne(organization!, tripId);
  }

  /** For callers that already decided who may see the trip. */
  async describeOne(organization: Types.ObjectId, tripId: Types.ObjectId): Promise<TripDto> {
    const [trip] = await this.findInOrganization(organization, { _id: tripId }, 1);
    if (!trip) throw notFound('Trip not found');
    return trip;
  }

  /** Trips matching the filter, newest first. */
  findTrips(viewer: Viewer, filter: Record<string, unknown>, limit = 50): Promise<TripDto[]> {
    return this.findInOrganization(requireOrganization(viewer.organization), filter, limit);
  }

  private async findInOrganization(organization: Types.ObjectId, filter: Record<string, unknown>, limit: number) {
    const page = { field: 'startedAt', direction: -1, page: 1, limit } as const;
    const { trips } = await this.repository.findTrips({ ...filter, organization }, page);
    return this.describe(organization, trips);
  }

  private async describe(organization: Types.ObjectId, trips: TripRow[]): Promise<TripDto[]> {
    const { settings } = await this.organizationsService.getById(organization.toString());
    return trips.map((trip) => toTripDto(trip, settings));
  }

  async listEvents(viewer: Viewer, { driverId, ...query }: EventsQueryDto) {
    const match = await this.tripsService.listMatch(viewer, driverId);
    return toEventsFor(viewer, await this.repository.findEvents(match, query));
  }

  /** The drivers the viewer can see, by name, each with their figures. */
  async listDrivers(viewer: Viewer) {
    return this.listDriversIn(await this.accessService.resolveScope(viewer));
  }

  async listDriversIn(scope: DriverScope) {
    if (scope.kind === 'none') return [];
    const [organization, drivers] = await Promise.all([
      this.organizationsService.getById(scope.organization.toString()),
      this.usersService.findDrivers(scope.organization, scope.kind === 'drivers' ? scope.drivers : undefined),
    ]);
    const figures = await this.driverFigures(
      organization._id,
      drivers.map(({ _id }) => _id),
    );
    return drivers.map((driver) => toDriverDto(driver, organization, figures.get(driver._id.toString())!));
  }

  /** One driver's figures, score history and points lost per incident type. */
  async driverProfile(viewer: Viewer, driverId: string) {
    const id = await this.tripsService.resolveDashboardDriver(viewer, driverId);
    const [organization, driver] = await Promise.all([
      this.organizationsService.getById(requireOrganization(viewer.organization).toString()),
      this.usersService.findById(id),
    ]);
    if (!driver) throw new NotFoundException('Driver not found');
    const [trips, breakdown] = await Promise.all([
      this.repository.findScoredTrips(organization._id, [driver._id]),
      this.repository.pointsByType(organization._id, driver._id),
    ]);
    return {
      driver: toDriverDto(driver, organization, summarizeTrips(trips)),
      history: toHistory(trips),
      breakdown,
      passThreshold: organization.settings.passThreshold,
    };
  }

  /** A driver's totals without a single trip, for an insurer they share their scores with. Null without an account. */
  async riskProfile(driverId: Types.ObjectId) {
    const driver = await this.usersService.findById(driverId.toString());
    if (!driver?.organization) return null;
    const [organization, trips, breakdown] = await Promise.all([
      this.organizationsService.getById(driver.organization.toString()),
      this.repository.findScoredTrips(driver.organization, [driverId]),
      this.repository.pointsByType(driver.organization, driverId),
    ]);
    const figures = summarizeTrips(trips);
    const incidents = breakdown.reduce((sum, { count }) => sum + count, 0);
    const rate = (per: number) => (per > 0 ? roundToOneDecimal(incidents / per) : 0);
    return {
      driver: toDriverDto(driver, organization, figures),
      rates: { per100Km: rate(figures.totalDistanceM / 100_000), perHour: rate(figures.totalDurationSec / 3600) },
      history: toHistory(trips).map((point) => ({ ...point, tripId: null })),
      breakdown,
    };
  }

  /** Each driver's figures by their id; the ones without trips have empty figures. */
  async driverFigures(organization: Types.ObjectId, drivers: Types.ObjectId[]): Promise<Map<string, DriverFigures>> {
    const byDriver = new Map<string, ScoredTripRow[]>(drivers.map((id) => [id.toString(), []]));
    if (drivers.length) {
      for (const trip of await this.repository.findScoredTrips(organization, drivers)) {
        byDriver.get(trip.driver.toString())?.push(trip);
      }
    }
    return new Map([...byDriver].map(([id, trips]) => [id, summarizeTrips(trips)]));
  }

  private async withEventType(scope: Record<string, unknown>, type: IncidentType) {
    return { _id: { $in: await this.incidentsService.findTripIds(scope, type) } };
  }
}

/** One point per trip, oldest first. */
const toHistory = (trips: ScoredTripRow[]) =>
  trips
    .map(({ _id, score, startedAt }) => ({ value: score, computedAt: startedAt.toISOString(), tripId: _id.toString() }))
    .reverse();

/** The review comment is for staff only. */
export function toEventsFor(viewer: Viewer, rows: EventRow[]) {
  const events = rows.map(toEventDto);
  if (viewer.role !== UserRole.DRIVER) return events;
  return events.map((event) => ({ ...event, review: { ...event.review, comment: null } }));
}

export function toDriverDto(driver: DriverUser, organization: OrganizationName, figures: DriverFigures) {
  return {
    _id: driver._id.toString(),
    name: driver.fullName,
    email: driver.email,
    organization: { _id: organization._id.toString(), name: organization.name },
    ...figures,
  };
}
