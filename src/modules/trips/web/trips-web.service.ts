import { type IncidentType, UserRole } from '@common/enums';
import { AccessService, type Viewer } from '@modules/access';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { UsersService } from '@modules/users/users.service';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { TripsService } from '../trips.service';
import { TRIP_SORT_FIELDS, type EventsQueryDto, type TripsListQueryDto } from './trips-web.dto';
import { type DriverFigures, summarizeTrips, toEventDto, toTripDto } from './trips-web.mapper';
import { type ScoredTripRow, TripsWebRepository } from './trips-web.repository';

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
    const scope = await this.tripsService.listMatch(viewer, driverId);
    // Only added to the scope with $and, so no filter can widen what the viewer sees
    const filters = await Promise.all([
      scope,
      vehicleId ? { vehicleId: new Types.ObjectId(vehicleId) } : {},
      status ? { status } : {},
      from || to ? { startedAt: { ...(from && { $gte: from }), ...(to && { $lte: to }) } } : {},
      eventType ? this.withEventType(scope, eventType) : {},
      q ? this.repository.searchFilter(organization, q) : {},
      managerId ? this.assignedTo(viewer, managerId) : {},
    ]);
    const field = TRIP_SORT_FIELDS[sort.replace(/^-/, '') as keyof typeof TRIP_SORT_FIELDS];
    const [{ settings }, { trips, total }] = await Promise.all([
      this.organizationsService.getById(organization.toString()),
      this.repository.findTrips({ $and: filters }, { field, direction: sort.startsWith('-') ? -1 : 1, page, limit }),
    ]);
    return {
      data: trips.map((trip) => toTripDto(trip, settings)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async listEvents(viewer: Viewer, { driverId, ...query }: EventsQueryDto) {
    const match = await this.tripsService.listMatch(viewer, driverId);
    const events = (await this.repository.findEvents(match, query)).map(toEventDto);
    if (viewer.role !== UserRole.DRIVER) return events;
    // The review comment is for staff only
    return events.map((event) => ({ ...event, review: { ...event.review, comment: null } }));
  }

  /** The drivers the viewer can see, by name, each with their figures. */
  async listDrivers(viewer: Viewer) {
    const scope = await this.accessService.resolveScope(viewer);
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
      history: trips
        .map(({ _id, score, startedAt }) => ({
          value: score,
          computedAt: startedAt.toISOString(),
          tripId: _id.toString(),
        }))
        .reverse(),
      breakdown,
      passThreshold: organization.settings.passThreshold,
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

  // Owners have no drivers of their own here, so asking for theirs means everyone's
  private async assignedTo(viewer: Viewer, managerId: string) {
    const organization = requireOrganization(viewer.organization);
    const { organizationOwner } = await this.organizationsService.getById(organization.toString());
    if (organizationOwner?.equals(managerId)) return {};
    return {
      driver: { $in: await this.accessService.findAssignedDrivers(new Types.ObjectId(managerId), organization) },
    };
  }
}

function toDriverDto(driver: DriverUser, organization: OrganizationName, figures: DriverFigures) {
  return {
    _id: driver._id.toString(),
    name: driver.fullName,
    email: driver.email,
    organization: { _id: organization._id.toString(), name: organization.name },
    ...figures,
  };
}
