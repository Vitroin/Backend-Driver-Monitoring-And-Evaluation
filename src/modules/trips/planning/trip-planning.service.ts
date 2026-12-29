import { AlertMode, Permission, TripOrigin, TripStatus, UserRole, UserStatus } from '@common/enums';
import { conflict, forbidden, invalid, notFound } from '@common/errors';
import { AccessService, effectivePermissions, type Viewer } from '@modules/access';
import { DEFAULT_FLEET_POLICY } from '@modules/organizations/fleet-policy';
import type { OrganizationDocument } from '@modules/organizations/organization.model';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { UsersService } from '@modules/users/users.service';
import type { VehicleDocument } from '@modules/vehicles/vehicle.model';
import { VehiclesService } from '@modules/vehicles/vehicles.service';
import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Types } from 'mongoose';
import { checkDeclaration } from '../fleet-trips/declaration';
import { TripRecordingRepository } from '../recording/trip-recording.repository';
import { TripRecordingService } from '../recording/trip-recording.service';
import type { Trip } from '../trips.model';
import { TripsService } from '../trips.service';
import type { DeclareTripDto, PlanTripDto, UpdateDeclarationDto } from './plan-trip.dto';
import { TripCounterRepository } from './trip-counter.repository';

/** A declared trip that didn't start within this time is cancelled. */
const DECLARATION_EXPIRES_MS = 2 * 60 * 60 * 1000;

/** What happens to a trip before and around recording: plan, declare, start, stop, cancel. Answers with the trip's id. */
@Injectable()
export class TripPlanningService {
  constructor(
    private readonly tripsRepository: TripRecordingRepository,
    private readonly tripCounterRepository: TripCounterRepository,
    private readonly recordingService: TripRecordingService,
    private readonly tripsService: TripsService,
    private readonly accessService: AccessService,
    private readonly usersService: UsersService,
    private readonly vehiclesService: VehiclesService,
    private readonly organizationsService: OrganizationsService,
  ) {}

  /** Staff plan a trip. In a fleet its driver has to confirm the job before they can start. */
  async plan(viewer: Viewer, dto: PlanTripDto): Promise<Types.ObjectId> {
    const organization = await this.organizationOf(viewer);
    const isFleet = organization.organizationType === OrganizationTypes.FLEET_COMPANY;
    const driver = new Types.ObjectId(dto.driverId);
    if (!(await this.accessService.canSeeDriver(viewer, driver))) throw notFound('Driver not found');
    const { status } = (await this.usersService.findById(dto.driverId))!;
    if (status === UserStatus.INACTIVE) {
      throw invalid('trips.create.errors.driverInactive', 'This driver is deactivated');
    }
    const vehicle = await this.vehiclesService.requireActive(organization._id, dto.vehicleId);
    const job = isFleet && dto.declaration ? this.checked(dto.declaration, organization) : null;
    return this.create(organization, vehicle, {
      driver,
      // Silent mock exams are for driving schools; fleet drivers always hear the warnings
      alertMode: isFleet ? AlertMode.STANDARD : dto.settings.alertMode,
      declaration: job,
      declarationConfirmed: !isFleet,
      ...(job && { declaredBy: viewer._id, declaredAt: new Date() }),
    });
  }

  /** A fleet driver declares the trip they are about to drive. */
  async declare(driver: Viewer, { vehicleId, declaration }: DeclareTripDto): Promise<Types.ObjectId> {
    const organization = await this.fleetOf(driver);
    const vehicle = await this.vehiclesService.requireActive(organization._id, vehicleId);
    const job = this.checked(declaration, organization);
    const declared = { status: TripStatus.PLANNED, origin: TripOrigin.DECLARED };
    const recording = { status: TripStatus.RECORDING };
    if (await this.tripsRepository.exists({ driver: driver._id, $or: [declared, recording] })) {
      throw conflict('trips.errors.driverBusy', 'You already have an open trip');
    }
    if (await this.tripsRepository.exists({ vehicleId: vehicle._id, $or: [declared, recording] })) {
      throw conflict('trips.errors.vehicleBusy', 'Someone else is using this vehicle');
    }
    return this.create(organization, vehicle, {
      driver: driver._id,
      origin: TripOrigin.DECLARED,
      declaration: job,
      declarationConfirmed: true,
      declaredBy: driver._id,
      declaredAt: new Date(),
    });
  }

  /** The driver confirms the job they were given, or corrects it. */
  async updateDeclaration(driver: Viewer, tripId: Types.ObjectId, dto: UpdateDeclarationDto): Promise<void> {
    const organization = await this.fleetOf(driver);
    const trip = await this.tripsRepository.findOne({ _id: tripId, organization: organization._id });
    if (!trip) throw notFound('Trip not found');
    if (!trip.driver.equals(driver._id)) throw forbidden('Only the driver of the trip can do this');
    const updated = await this.tripsRepository.updateOne(
      { _id: tripId, status: { $in: [TripStatus.PLANNED, TripStatus.RECORDING] } },
      {
        $set: {
          declaration: this.checked(dto.declaration, organization),
          declarationConfirmed: true,
          declaredBy: driver._id,
          declaredAt: new Date(),
        },
      },
    );
    if (!updated) throw invalidState();
  }

  async start(viewer: Viewer, tripId: Types.ObjectId): Promise<void> {
    await this.controlled(viewer, tripId);
    await this.recordingService.startPlanned(tripId);
  }

  async stop(viewer: Viewer, tripId: Types.ObjectId): Promise<void> {
    const { driver } = await this.controlled(viewer, tripId);
    await this.recordingService.stop({ _id: driver }, tripId);
  }

  /** Staff, or the driver of a trip they declared themselves. */
  async cancel(viewer: Viewer, tripId: Types.ObjectId): Promise<void> {
    await this.tripsService.findViewableTrip(viewer, tripId);
    if (viewer.role === UserRole.DRIVER) {
      const own = { _id: tripId, driver: viewer._id, origin: TripOrigin.DECLARED };
      if (!(await this.tripsRepository.exists(own))) throw forbidden('Your manager planned this trip');
    } else {
      requirePermission(viewer);
    }
    const cancelled = await this.tripsRepository.updateOne(
      { _id: tripId, status: TripStatus.PLANNED },
      { $set: { status: TripStatus.CANCELLED } },
    );
    if (!cancelled) throw invalidState();
  }

  /** The fleet driver's open trips. */
  async taskFilter(driver: Viewer): Promise<Record<string, unknown>> {
    const { _id } = await this.fleetOf(driver);
    return { organization: _id, driver: driver._id, status: { $in: [TripStatus.PLANNED, TripStatus.RECORDING] } };
  }

  @Cron(CronExpression.EVERY_10_MINUTES, { name: 'cancel-expired-declarations' })
  async cancelExpired(): Promise<void> {
    const declaredAt = { $lt: new Date(Date.now() - DECLARATION_EXPIRES_MS) };
    await this.tripsRepository.updateMany(
      { status: TripStatus.PLANNED, origin: TripOrigin.DECLARED, declaredAt },
      { $set: { status: TripStatus.CANCELLED } },
    );
  }

  private async create(organization: OrganizationDocument, vehicle: VehicleDocument, fields: Partial<Trip>) {
    const trip = await this.tripsRepository.create({
      ...fields,
      code: await this.tripCounterRepository.nextCode(),
      organization: organization._id,
      vehicleId: vehicle._id,
      vehicle: vehicle.label, // its label now, so a later rename doesn't change this trip
      speedLimitKmh: vehicle.speedLimitKmh ?? organization.settings.speedLimitKmh,
      status: TripStatus.PLANNED,
      startedAt: new Date(),
    });
    return trip._id;
  }

  private checked(declaration: DeclareTripDto['declaration'], { settings }: OrganizationDocument) {
    return checkDeclaration(declaration, settings.fleet ?? DEFAULT_FLEET_POLICY);
  }

  /** The trip's own driver, or staff who may manage trips. */
  private async controlled(viewer: Viewer, tripId: Types.ObjectId) {
    const trip = await this.tripsService.findViewableTrip(viewer, tripId);
    if (!trip.driver.equals(viewer._id)) requirePermission(viewer);
    return trip;
  }

  private organizationOf(viewer: Viewer): Promise<OrganizationDocument> {
    return this.organizationsService.getById(requireOrganization(viewer.organization).toString());
  }

  private async fleetOf(driver: Viewer): Promise<OrganizationDocument> {
    const organization = await this.organizationOf(driver);
    if (organization.organizationType !== OrganizationTypes.FLEET_COMPANY) throw forbidden('For fleet drivers');
    return organization;
  }
}

const invalidState = () => conflict('errors.invalidState', 'The trip has already moved on');

function requirePermission(viewer: Viewer) {
  if (!effectivePermissions(viewer).includes(Permission.TRIPS_MANAGE)) throw forbidden('Needs trips_manage');
}
