import {
  DefectArea,
  DefectOutcome,
  IncidentSeverity,
  Permission,
  ReviewStatus,
  UserRole,
  UserStatus,
  VehicleStatus,
} from '@common/enums';
import { conflict, forbidden, invalid, notFound } from '@common/errors';
import { AccessService, effectivePermissions, inScope, type Viewer } from '@modules/access';
import { Defect } from '@modules/defects/defect.model';
import { IncidentsService } from '@modules/incidents/incidents.service';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { complianceFlags } from '@modules/trips/fleet-trips/compliance';
import { TRIP_COMPLETED_EVENT } from '@modules/trips/helpers';
import { TripsRepository } from '@modules/trips/trips.repository';
import { TripsService } from '@modules/trips/trips.service';
import { TripDetailsService } from '@modules/trips/web/trip-details.service';
import { UsersService } from '@modules/users/users.service';
import { VehiclesService } from '@modules/vehicles/vehicles.service';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { TransactionService } from '@shared/modules/transactions/transactions.service';
import { Model, mongo, Types } from 'mongoose';
import type { CloseExceptionDto, ExceptionsQueryDto, ReportDefectDto } from './exception.dto';
import { ExceptionKind, ExceptionOutcome, FleetException, OUTCOMES } from './exception.model';

type Person = { _id: Types.ObjectId; fullName: string } | null;
type ExceptionRow = Omit<FleetException, 'driver' | 'closedBy'> & {
  _id: Types.ObjectId;
  driver: Person;
  closedBy: Person;
};

const VEHICLE_STATUS: Partial<Record<ExceptionOutcome, VehicleStatus>> = {
  [ExceptionOutcome.SENT_TO_MAINTENANCE]: VehicleStatus.MAINTENANCE,
  [ExceptionOutcome.TAKEN_OUT_OF_SERVICE]: VehicleStatus.OUT_OF_SERVICE,
};
const MAX_LISTED = 500;

/**
 * What needs a fleet manager. One rule for every company decides what comes in: severe incidents, medium ones on a trip
 * with hazardous goods, broken fleet rules, disputes and defects.
 */
@Injectable()
export class ExceptionsService {
  private readonly logger = new Logger(ExceptionsService.name);

  constructor(
    @InjectModel(FleetException.name) private readonly exceptionModel: Model<FleetException>,
    @InjectModel(Defect.name) private readonly defectModel: Model<Defect>,
    private readonly accessService: AccessService,
    private readonly usersService: UsersService,
    private readonly organizationsService: OrganizationsService,
    private readonly vehiclesService: VehiclesService,
    private readonly tripsService: TripsService,
    private readonly tripsRepository: TripsRepository,
    private readonly tripDetailsService: TripDetailsService,
    private readonly incidentsService: IncidentsService,
    private readonly transactions: TransactionService,
  ) {}

  /** Hazardous goods first, then the most severe, then the newest. */
  async list(viewer: Viewer, { state, scope, kind, tripId }: ExceptionsQueryDto) {
    const organization = requireOrganization(viewer.organization);
    const rows = await this.find({
      organization,
      closedAt: state === 'OPEN' ? null : { $ne: null },
      ...(kind && { kind }),
      ...(tripId && { trip: new Types.ObjectId(tripId) }),
    });
    const visible = scope === 'ALL' ? await this.seenBy(viewer, rows) : await this.routedTo(viewer, organization, rows);
    const rank = ({ hazmat, severity }: ExceptionRow) => (hazmat ? 0 : 10) + 3 - (severity ?? 0);
    return visible.sort((a, b) => rank(a) - rank(b) || b.openedAt.getTime() - a.openedAt.getTime()).map(toDto);
  }

  /** Closes it with an outcome, which may also re-score the trip, answer the driver or change the vehicle's status. */
  async close(viewer: Viewer, id: Types.ObjectId, { outcome, note }: CloseExceptionDto) {
    const organization = requireOrganization(viewer.organization);
    const [item] = await this.seenBy(viewer, await this.find({ _id: id, organization }));
    if (!item) throw notFound('Exception not found');
    if (item.closedAt) throw conflict('fleet.exceptions.errors.closed', 'This is already closed');
    if (!OUTCOMES[item.kind].includes(outcome)) {
      throw invalid('fleet.exceptions.errors.outcome', `${outcome} doesn't fit ${item.kind}`);
    }
    const status = VEHICLE_STATUS[outcome];
    if (status && !effectivePermissions(viewer).includes(Permission.VEHICLES_MANAGE)) {
      throw forbidden('Needs vehicles_manage');
    }

    await this.transactions.run(async () => {
      // "Still open" is part of the filter, so two managers can't both close it
      const closed = await this.exceptionModel
        .findOneAndUpdate(
          { _id: id, closedAt: null },
          { $set: { closedAt: new Date(), closedBy: viewer._id, outcome, note: note || null } },
        )
        .exec();
      if (!closed) throw conflict('fleet.exceptions.errors.closed', 'This is already closed');
      if (item.event) await this.settleEvent(viewer, item.event, item.kind, outcome, note || null);
      if (item.defect) {
        await this.defectModel
          .updateOne(
            { _id: item.defect },
            {
              $set: {
                outcome: DEFECT_OUTCOME[outcome],
                reply: note || null,
                closedBy: viewer._id,
                closedAt: new Date(),
              },
            },
          )
          .exec();
      }
      if (status && item.vehicle) await this.vehiclesService.setStatus(organization, item.vehicle, status);
    });
    return toDto((await this.find({ _id: id }))[0]);
  }

  /** A driver or staff member of the fleet reports a problem with a vehicle. */
  async reportDefect(reporter: Viewer, vehicleId: Types.ObjectId, { area, note }: ReportDefectDto) {
    const organization = await this.requireFleet(reporter);
    const vehicle = await this.vehiclesService.get(organization, vehicleId); // 404 outside the fleet
    await this.transactions.run(async () => {
      const _id = new Types.ObjectId();
      const base = { organization, driver: reporter._id, vehicle: vehicleId };
      await new this.defectModel({ ...base, _id, area: area.toLowerCase() as DefectArea, note: note ?? '' }).save();
      await new this.exceptionModel({
        ...base,
        kind: ExceptionKind.DEFECT,
        openedAt: new Date(),
        defect: _id,
        defectArea: area,
        vehicleLabel: vehicle.label,
        comment: note || null,
      }).save();
    });
    return this.vehiclesService.get(organization, vehicleId);
  }

  /** A fleet driver disagrees with one of their own incidents, once. */
  async dispute(driver: Viewer, eventId: Types.ObjectId, comment: string) {
    const organization = await this.requireFleet(driver);
    await this.transactions.run(async () => {
      const { trip, type, severity } = await this.tripDetailsService.dispute(driver, eventId, comment);
      const { vehicleId, vehicle, declaration } = (await this.tripsRepository.findById(trip.toString()))!;
      await new this.exceptionModel({
        organization,
        kind: ExceptionKind.DISPUTE,
        openedAt: new Date(),
        hazmat: declaration?.hazmat ?? false,
        trip,
        event: eventId,
        eventType: type,
        severity,
        driver: driver._id,
        vehicle: vehicleId,
        vehicleLabel: vehicle,
        comment,
      }).save();
    });
    return this.tripDetailsService.event(driver, eventId);
  }

  /** A processed fleet trip is checked against the rules; what breaks one goes to the managers. */
  @OnEvent(TRIP_COMPLETED_EVENT)
  async checkTrip(tripId: Types.ObjectId): Promise<void> {
    try {
      const trip = await this.tripsRepository.findById(tripId.toString());
      if (!trip?.organization) return;
      const { organizationType } = await this.organizationsService.getById(trip.organization.toString());
      if (organizationType !== OrganizationTypes.FLEET_COMPANY) return;

      const [vehicle, driver, incidents] = await Promise.all([
        trip.vehicleId && this.vehiclesService.findById(trip.vehicleId),
        this.usersService.findById(trip.driver.toString()),
        this.incidentsService.findByTrip(tripId),
      ]);
      const flags = complianceFlags(trip, vehicle, driver);
      await this.tripsRepository.updateById(trip.id as string, { $set: { flags } });
      const hazmat = trip.declaration?.hazmat ?? false;
      const base = {
        organization: trip.organization,
        hazmat,
        trip: trip._id,
        driver: trip.driver,
        vehicle: trip.vehicleId,
        vehicleLabel: trip.vehicle,
      };
      const lowest = hazmat ? IncidentSeverity.MEDIUM : IncidentSeverity.HIGH;
      const items: Partial<FleetException>[] = incidents
        .filter(({ pointsDeducted, severity }) => pointsDeducted > 0 && severity >= lowest)
        .map(({ _id, type, severity, occurredAt }) => ({
          ...base,
          kind: hazmat ? ExceptionKind.HAZMAT_INCIDENT : ExceptionKind.SEVERE_INCIDENT,
          openedAt: occurredAt,
          event: _id,
          eventType: type,
          severity,
        }));
      if (flags.length) items.push({ ...base, kind: ExceptionKind.COMPLIANCE, openedAt: new Date(), flags });
      if (items.length) await this.exceptionModel.insertMany(items, { ordered: false });
    } catch (error) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) return; // checked before
      this.logger.error(`The rules were not checked for trip ${tripId.toString()}`, error);
    }
  }

  private async settleEvent(
    viewer: Viewer,
    event: Types.ObjectId,
    kind: ExceptionKind,
    outcome: ExceptionOutcome,
    note: string | null,
  ) {
    const isFalse = outcome === ExceptionOutcome.FALSE_DETECTION || outcome === ExceptionOutcome.DISMISSED;
    if (kind !== ExceptionKind.DISPUTE && !isFalse) return;
    await this.tripsService.reviewEvent(viewer, event, {
      status: isFalse ? ReviewStatus.FALSE_POSITIVE : ReviewStatus.CONFIRMED,
      comment: note,
      action: null,
      reply: kind === ExceptionKind.DISPUTE ? note : null,
    });
  }

  private async seenBy(viewer: Viewer, rows: ExceptionRow[]): Promise<ExceptionRow[]> {
    const scope = await this.accessService.resolveScope(viewer);
    return rows.filter(({ driver, organization }) => {
      if (scope.kind === 'organization') return true;
      return !!driver && (driver._id.equals(viewer._id) || inScope(scope, { driver: driver._id, organization }));
    });
  }

  /**
   * The people the driver is assigned to; for a driver without anyone, every manager who sees all drivers and handles
   * exceptions; and without such a manager, the owner.
   */
  private async routedTo(viewer: Viewer, organization: Types.ObjectId, rows: ExceptionRow[]): Promise<ExceptionRow[]> {
    const staff = (await this.usersService.findStaff(organization)).filter(
      ({ status }) => status === UserStatus.ACTIVE,
    );
    const isActive = (id: Types.ObjectId) => staff.some(({ _id }) => _id.equals(id));
    const assigned = new Map<string, Types.ObjectId[]>();
    for (const { driver, supervisor } of await this.accessService.findAssignments(organization)) {
      if (isActive(supervisor))
        assigned.set(driver.toString(), [...(assigned.get(driver.toString()) ?? []), supervisor]);
    }
    const handlers = staff.filter((user) => {
      const held = effectivePermissions(user);
      return (
        user.role === UserRole.FLEET_ANALYST &&
        held.includes(Permission.DRIVERS_VIEW) &&
        held.includes(Permission.INCIDENTS_MANAGE)
      );
    });
    const others = handlers.length ? handlers : staff.filter(({ role }) => role === UserRole.FLEET_MANAGER);
    return rows.filter(({ driver }) => {
      const recipients = (driver && assigned.get(driver._id.toString())) ?? others.map(({ _id }) => _id);
      return recipients.some((id) => id.equals(viewer._id));
    });
  }

  private async requireFleet(viewer: Viewer): Promise<Types.ObjectId> {
    const { _id, organizationType } = await this.organizationsService.getById(
      requireOrganization(viewer.organization).toString(),
    );
    if (organizationType !== OrganizationTypes.FLEET_COMPANY) throw notFound('For fleets only');
    return _id;
  }

  private find(filter: Record<string, unknown>): Promise<ExceptionRow[]> {
    return this.exceptionModel
      .find(filter)
      .sort({ openedAt: -1 })
      .limit(MAX_LISTED)
      .populate('driver', 'fullName')
      .populate('closedBy', 'fullName')
      .lean<ExceptionRow[]>()
      .exec();
  }
}

const DEFECT_OUTCOME: Partial<Record<ExceptionOutcome, DefectOutcome>> = {
  [ExceptionOutcome.FIXED]: DefectOutcome.FIXED,
  [ExceptionOutcome.NOT_A_DEFECT]: DefectOutcome.NOT_A_DEFECT,
  [ExceptionOutcome.SENT_TO_MAINTENANCE]: DefectOutcome.SENT_TO_MAINTENANCE,
  [ExceptionOutcome.TAKEN_OUT_OF_SERVICE]: DefectOutcome.TAKEN_OUT_OF_SERVICE,
};

const person = (user: Person) => user && { _id: user._id.toString(), name: user.fullName };

/** The web app's FleetExceptionDto. */
const toDto = (item: ExceptionRow) => ({
  _id: item._id.toString(),
  kind: item.kind,
  openedAt: item.openedAt.toISOString(),
  hazmat: item.hazmat,
  tripId: item.trip?.toString() ?? null,
  eventId: item.event?.toString() ?? null,
  eventType: item.eventType,
  severity: item.severity,
  defectId: item.defect?.toString() ?? null,
  defectArea: item.defectArea,
  flags: item.flags,
  driver: person(item.driver),
  vehicle: item.vehicle && item.vehicleLabel ? { _id: item.vehicle.toString(), label: item.vehicleLabel } : null,
  comment: item.comment,
  closedAt: item.closedAt?.toISOString() ?? null,
  closedBy: person(item.closedBy),
  outcome: item.outcome,
  note: item.note,
});
