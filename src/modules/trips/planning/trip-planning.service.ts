import type { DataResponseDto, MessageResponseDto } from '@common';
import { TripStatus, UserStatus } from '@common/enums';
import { AccessService, type Viewer } from '@modules/access';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { UsersService } from '@modules/users/users.service';
import { VehiclesService } from '@modules/vehicles/vehicles.service';
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Types } from 'mongoose';
import { TripsService } from '../trips.service';
import type { PlanTripDto, UpdatePlannedTripDto } from './dtos';
import type { PlannedTripDto } from './planned-trip.response';
import { TripCounterRepository } from './trip-counter.repository';
import { TripPlanningRepository } from './trip-planning.repository';
import { safetyProblems } from './trip-safety';

/**
 * Trips that haven't started: plan, change, cancel. The controller checks TRIPS_MANAGE; here the driver must be in
 * the viewer's scope, the vehicle an active one of the same organization, and both allowed to do the trip.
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

    const fields = await this.checkedFields(viewer, organization, dto);
    const code = await this.tripCounterRepository.nextCode();
    const { _id: tripId } = await this.planningRepository.create({ ...fields, code, organization });
    return { message: 'Trip planned', data: await this.toResponse(tripId) };
  }

  /** The fields that weren't sent keep their value, and the whole trip is checked again. */
  async update(viewer: Viewer, tripId: Types.ObjectId, dto: UpdatePlannedTripDto): Promise<DataResponseDto<PlannedTripDto>> {
    const { organization } = await this.requirePlanned(viewer, tripId);
    const trip = await this.planningRepository.findById(tripId.toString());
    if (!trip) throw new NotFoundException('Trip not found');

    const vehicleId = dto.vehicleId ?? trip.vehicleId?.toString();
    if (!vehicleId) throw new UnprocessableEntityException('Choose a vehicle for this trip');
    const fields = await this.checkedFields(viewer, organization, {
      driverId: dto.driverId ?? trip.driver.toString(),
      vehicleId,
      startedAt: dto.startedAt ?? trip.startedAt,
      cargo: dto.cargo === undefined ? trip.cargo : dto.cargo,
    });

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

  /** The trip's fields, once the driver and vehicle are found and allowed to do it (422 with every reason if not). */
  private async checkedFields(viewer: Viewer, organization: Types.ObjectId, { driverId, vehicleId, startedAt, cargo = null }: PlanTripDto) {
    const [driver, vehicle] = await Promise.all([
      this.requireDriver(viewer, organization, driverId),
      this.vehiclesService.requireActive(organization, vehicleId),
    ]);
    const problems = safetyProblems({ driver, vehicle, cargo, startedAt });
    if (problems.length) throw new UnprocessableEntityException(problems.join('. '));

    return {
      driver: driver._id,
      vehicleId: vehicle._id,
      vehicle: vehicle.label, // its label now, so a later rename doesn't change this trip
      speedLimitKmh: vehicle.speedLimitKmh ?? (await this.organizationSpeedLimit(organization)),
      startedAt,
      cargo,
    };
  }

  /** The driver, if they are in the viewer's scope and their account isn't deactivated. */
  private async requireDriver(viewer: Viewer, organization: Types.ObjectId, driverId: string) {
    const [visible, driver] = await Promise.all([
      this.accessService.canSeeDriver(viewer, new Types.ObjectId(driverId)),
      this.usersService.findDriverInOrganization(driverId, organization.toString()),
    ]);
    if (!visible || !driver) throw new UnprocessableEntityException('Driver not found');
    if (driver.status === UserStatus.INACTIVE) throw new UnprocessableEntityException('This driver is deactivated');
    return driver;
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
      cargo: trip.cargo ?? null,
      speedLimitKmh: trip.speedLimitKmh,
    };
  }
}
