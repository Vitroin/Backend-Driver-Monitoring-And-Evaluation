import type { DataResponseDto } from '@common';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
    const organization = this.requireOrganization(organizationId);
    const vehicles = await this.vehiclesRepository.findInOrganization(organization, status);
    return { message: 'Vehicles', data: vehicles.map((vehicle) => this.toResponse(vehicle)) };
  }

  async get(organizationId: OrganizationId, vehicleId: Types.ObjectId): Promise<DataResponseDto<VehicleResponseDto>> {
    const organization = this.requireOrganization(organizationId);
    const vehicle = await this.vehiclesRepository.findOne({ _id: vehicleId, organization });
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    return { message: 'Vehicle', data: this.toResponse(vehicle) };
  }

  async create(organizationId: OrganizationId, dto: CreateVehicleDto): Promise<DataResponseDto<VehicleResponseDto>> {
    const organization = this.requireOrganization(organizationId);
    const vehicle = await this.rejectDuplicates(() => this.vehiclesRepository.create({ ...dto, organization }));
    return { message: 'Vehicle added', data: this.toResponse(vehicle) };
  }

  async update(
    organizationId: OrganizationId,
    vehicleId: Types.ObjectId,
    dto: UpdateVehicleDto,
  ): Promise<DataResponseDto<VehicleResponseDto>> {
    const organization = this.requireOrganization(organizationId);
    // The organization is part of the filter, so another organization's vehicle is a 404 like a missing one
    const vehicle = await this.rejectDuplicates(() =>
      this.vehiclesRepository.updateOne({ _id: vehicleId, organization }, { $set: dto }),
    );
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    return { message: 'Vehicle updated', data: this.toResponse(vehicle) };
  }

  private requireOrganization(organizationId: OrganizationId): Types.ObjectId {
    if (!organizationId) throw new NotFoundException('Organization not found');
    return organizationId;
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
      createdAt: vehicle.createdAt.toISOString(),
    };
  }
}
