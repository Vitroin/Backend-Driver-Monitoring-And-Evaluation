import type { DataResponseDto, MessageResponseDto } from '@common';
import { TripStatus, UserStatus } from '@common/enums';
import { AccessService, type Viewer } from '@modules/access';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { UsersService } from '@modules/users/users.service';
import { VehiclesService } from '@modules/vehicles/vehicles.service';
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Types } from 'mongoose';
import type { Trip } from '../trips.model';
import { TripsService } from '../trips.service';
import type { PlanTripDto, UpdatePlannedTripDto } from './dtos';
import type { PlannedTripDto } from './planned-trip.response';
import { TripCounterRepository } from './trip-counter.repository';
import { TripPlanningRepository } from './trip-planning.repository';

/**
 * Trips that haven't started: plan, change, cancel. The controller checks TRIPS_MANAGE; here the driver must be in
 * the viewer's scope and the vehicle must be an active one of the same organization.
 */
@Injectable()
export class TripPlanningService {
  constructor(
    private readonly planningRepository: TripPlanningRepository,
    private readonly tripCounterRepository: TripCounterRepository,
    private readonly tripsService: TripsService,
    private readonly accessService: AccessService,
    private readonly usersService: UsersService,
    private readonly vehiclesService: VehiclesService,
    private readonly organizationsService: OrganizationsService,
  ) {}

  async plan(viewer: Viewer, dto: PlanTripDto): Promise<DataResponseDto<PlannedTripDto>> {
    const { organization } = viewer;
    if (!organization) throw new NotFoundException('Organization not found');

    const driver = await this.requireDriver(viewer, organization, dto.driverId);
    const vehicle = await this.vehicleFields(organization, dto.vehicleId);
    const { _id: tripId } = await this.planningRepository.create({
      code: await this.tripCounterRepository.nextCode(),
      organization,
      driver,
      ...vehicle,
      startedAt: dto.startedAt,
    });
    return { message: 'Trip planned', data: await this.toResponse(tripId) };
  }

  async update(viewer: Viewer, tripId: Types.ObjectId, dto: UpdatePlannedTripDto): Promise<DataResponseDto<PlannedTripDto>> {
    const { organization } = await this.requirePlanned(viewer, tripId);

    const fields: Partial<Trip> = {};
    if (dto.driverId) fields.driver = await this.requireDriver(viewer, organization, dto.driverId);
    if (dto.vehicleId) Object.assign(fields, await this.vehicleFields(organization, dto.vehicleId));
    if (dto.startedAt) fields.startedAt = dto.startedAt;

    if (!(await this.planningRepository.updatePlanned(tripId, fields))) this.throwNotPlanned();
    return { message: 'Trip updated', data: await this.toResponse(tripId) };
  }

  async cancel(viewer: Viewer, tripId: Types.ObjectId): Promise<MessageResponseDto> {
    await this.requirePlanned(viewer, tripId);
    if (!(await this.planningRepository.deletePlanned(tripId))) this.throwNotPlanned();
    return { message: 'Trip cancelled' };
  }

  /** 404 outside the viewer's scope, 409 once the trip has started. */
  private async requirePlanned(viewer: Viewer, tripId: Types.ObjectId) {
    const trip = await this.tripsService.findViewableTrip(viewer, tripId);
    if (trip.status !== TripStatus.PLANNED) this.throwNotPlanned();
    return trip;
  }

  private throwNotPlanned(): never {
    throw new ConflictException('Only a planned trip can be changed or cancelled');
  }

  /** The driver's id, if they are in the viewer's scope and their account isn't deactivated. */
  private async requireDriver(viewer: Viewer, organization: Types.ObjectId, driverId: string): Promise<Types.ObjectId> {
    const [visible, driver] = await Promise.all([
      this.accessService.canSeeDriver(viewer, new Types.ObjectId(driverId)),
      this.usersService.findDriverInOrganization(driverId, organization.toString()),
    ]);
    if (!visible || !driver) throw new UnprocessableEntityException('Driver not found');
    if (driver.status === UserStatus.INACTIVE) throw new UnprocessableEntityException('This driver is deactivated');
    return driver._id;
  }

  /** What a trip stores about its vehicle: the link, its label at the time, and the speed limit that applies. */
  private async vehicleFields(organization: Types.ObjectId, vehicleId: string) {
    const vehicle = await this.vehiclesService.requireActive(organization, vehicleId);
    return {
      vehicleId: vehicle._id,
      vehicle: vehicle.label,
      speedLimitKmh: vehicle.speedLimitKmh ?? (await this.organizationSpeedLimit(organization)),
    };
  }

  private async organizationSpeedLimit(organizationId: Types.ObjectId): Promise<number> {
    const organization = await this.organizationsService.findById(organizationId.toString());
    if (!organization) throw new NotFoundException('Organization not found');
    return organization.settings.speedLimitKmh;
  }

  private async toResponse(tripId: Types.ObjectId): Promise<PlannedTripDto> {
    const trip = await this.planningRepository.findWithDriver(tripId);
    if (!trip) throw new NotFoundException('Trip not found');
    return {
      _id: trip._id.toString(),
      code: trip.code,
      status: trip.status,
      startedAt: trip.startedAt.toISOString(),
      driver: trip.driver && { _id: trip.driver._id.toString(), name: trip.driver.fullName },
      vehicleId: trip.vehicleId?.toString() ?? null,
      vehicle: trip.vehicle,
      speedLimitKmh: trip.speedLimitKmh,
    };
  }
}
