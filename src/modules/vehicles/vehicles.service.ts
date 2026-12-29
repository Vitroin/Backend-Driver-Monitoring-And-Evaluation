import type { DataResponseDto } from '@common';
import { VehicleStatus } from '@common/enums';
import { requireOrganization } from '@modules/organizations/require-organization';
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { mongo, Types } from 'mongoose';
import type { CreateVehicleDto, UpdateVehicleDto, VehiclesQueryDto } from './dtos';
import type { VehicleResponseDto } from './response';
import type { VehicleDocument } from './vehicle.model';
import { VehiclesRepository } from './vehicles.repository';

// The logged-in user's organization; the super admin has none
type OrganizationId = Types.ObjectId | null | undefined;

@Injectable()
export class VehiclesService {
  constructor(private readonly vehiclesRepository: VehiclesRepository) {}

  async list(organizationId: OrganizationId, { status }: VehiclesQueryDto): Promise<DataResponseDto<VehicleResponseDto[]>> {
    const organization = requireOrganization(organizationId);
    const vehicles = await this.vehiclesRepository.findInOrganization(organization, status);
    return { message: 'Vehicles', data: vehicles.map((vehicle) => this.toResponse(vehicle)) };
  }

  async get(organizationId: OrganizationId, vehicleId: Types.ObjectId): Promise<DataResponseDto<VehicleResponseDto>> {
    const organization = requireOrganization(organizationId);
    const vehicle = await this.vehiclesRepository.findOne({ _id: vehicleId, organization });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    return { message: 'Vehicle', data: this.toResponse(vehicle) };
  }

  async create(organizationId: OrganizationId, dto: CreateVehicleDto): Promise<DataResponseDto<VehicleResponseDto>> {
    const organization = requireOrganization(organizationId);
    const vehicle = await this.rejectDuplicates(() => this.vehiclesRepository.create({ ...dto, organization }));
    return { message: 'Vehicle added', data: this.toResponse(vehicle) };
  }

  async update(
    organizationId: OrganizationId,
    vehicleId: Types.ObjectId,
    dto: UpdateVehicleDto,
  ): Promise<DataResponseDto<VehicleResponseDto>> {
    const organization = requireOrganization(organizationId);
    // The organization is part of the filter, so another organization's vehicle is a 404 like a missing one
    const vehicle = await this.rejectDuplicates(() =>
      this.vehiclesRepository.updateOne({ _id: vehicleId, organization }, { $set: dto }),
    );
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    return { message: 'Vehicle updated', data: this.toResponse(vehicle) };
  }

  /** The vehicle for a new or changed trip: one of the organization's, and active. Used by trip planning. */
  async requireActive(organization: Types.ObjectId, vehicleId: string): Promise<VehicleDocument> {
    const vehicle = await this.vehiclesRepository.findOne({ _id: vehicleId, organization });
    if (!vehicle) throw new UnprocessableEntityException('Vehicle not found');
    if (vehicle.status !== VehicleStatus.ACTIVE) {
      throw new UnprocessableEntityException(`This vehicle can't be used: its status is ${vehicle.status}`);
    }
    return vehicle;
  }

  /** Turns a unique-index error into a 409 that says which field is taken. */
  private async rejectDuplicates<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        const field = error.keyPattern?.plate ? 'plate' : 'label';
        throw new ConflictException(`Another vehicle already has this ${field}`);
      }
      throw error;
    }
  }

  private toResponse(vehicle: VehicleDocument): VehicleResponseDto {
    return {
      _id: vehicle._id.toString(),
      label: vehicle.label,
      plate: vehicle.plate,
      manufacturer: vehicle.manufacturer,
      model: vehicle.model,
      year: vehicle.year,
      status: vehicle.status,
      speedLimitKmh: vehicle.speedLimitKmh,
      type: vehicle.type,
      calibration: vehicle.calibration && {
        wheelCircumferenceM: vehicle.calibration.wheelCircumferenceM,
        pulsesPerRevolution: vehicle.calibration.pulsesPerRevolution,
        imuMounting: vehicle.calibration.imuMounting,
      },
      maxLoadKg: vehicle.maxLoadKg,
      hazmatApproved: vehicle.hazmatApproved,
      registrationExpiresOn: vehicle.registrationExpiresOn,
      insuranceExpiresOn: vehicle.insuranceExpiresOn,
      createdAt: vehicle.createdAt.toISOString(),
    };
  }
}
