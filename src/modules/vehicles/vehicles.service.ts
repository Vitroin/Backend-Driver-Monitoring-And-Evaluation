import { VehicleStatus } from '@common/enums';
import { conflict, invalid, notFound } from '@common/errors';
import { Defect } from '@modules/defects/defect.model';
import type { OrganizationDocument } from '@modules/organizations/organization.model';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, mongo, Types } from 'mongoose';
import type { CreateVehicleDto, FleetProfileDto, UpdateVehicleDto, VehiclesQueryDto } from './dtos';
import type { Vehicle, VehicleDocument } from './vehicle.model';
import { type OpenDefect, toVehicleDto, type VehicleDto, WEB_STATUS } from './vehicle.mapper';
import { VehiclesRepository } from './vehicles.repository';

// The logged-in user's organization; the super admin has none
type OrganizationId = Types.ObjectId | null | undefined;

@Injectable()
export class VehiclesService {
  constructor(
    private readonly vehiclesRepository: VehiclesRepository,
    private readonly organizationsService: OrganizationsService,
    // The reports themselves are handled by FleetModule
    @InjectModel(Defect.name) private readonly defectModel: Model<Defect>,
  ) {}

  async list(organizationId: OrganizationId, { status }: VehiclesQueryDto = {}): Promise<VehicleDto[]> {
    const organization = await this.organizationOf(organizationId);
    return this.describe(organization, await this.vehiclesRepository.findInOrganization(organization._id, status));
  }

  async get(organizationId: OrganizationId, vehicleId: Types.ObjectId): Promise<VehicleDto> {
    const organization = await this.organizationOf(organizationId);
    const vehicle = await this.vehiclesRepository.findOne({ _id: vehicleId, organization: organization._id });
    if (!vehicle) throw notFound('Vehicle not found');
    return (await this.describe(organization, [vehicle]))[0];
  }

  async create(
    organizationId: OrganizationId,
    { fleet, label, type, calibration }: CreateVehicleDto,
  ): Promise<VehicleDto> {
    const organization = await this.organizationOf(organizationId);
    const profile = this.profileFields(organization, fleet);
    const vehicle = await this.rejectDuplicates(() =>
      this.vehiclesRepository.create({
        ...profile,
        organization: organization._id,
        label: checkedLabel(label || fleet?.plate),
        type: type || [fleet?.make, fleet?.model].filter(Boolean).join(' ') || null,
        calibration,
      }),
    );
    return (await this.describe(organization, [vehicle]))[0];
  }

  async update(organizationId: OrganizationId, vehicleId: Types.ObjectId, dto: UpdateVehicleDto): Promise<VehicleDto> {
    const organization = await this.organizationOf(organizationId);
    const filter = { _id: vehicleId, organization: organization._id }; // another company's vehicle is a 404
    const current = await this.vehiclesRepository.findOne(filter);
    if (!current) throw notFound('Vehicle not found');
    const { label, type, calibration, fleet } = dto;
    const fields: Partial<Vehicle> = {
      ...(fleet && this.profileFields(organization, fleet)),
      ...(label !== undefined && { label: checkedLabel(label || fleet?.plate || current.plate) }),
      ...(type && { type }),
      ...(calibration && { calibration }),
    };
    const vehicle = await this.rejectDuplicates(() => this.vehiclesRepository.updateOne(filter, { $set: fields }));
    if (!vehicle) throw notFound('Vehicle not found');
    return (await this.describe(organization, [vehicle]))[0];
  }

  async setStatus(organization: Types.ObjectId, vehicleId: Types.ObjectId, status: VehicleStatus): Promise<void> {
    await this.vehiclesRepository.updateOne({ _id: vehicleId, organization }, { $set: { status } });
  }

  /** The vehicle for a new trip: one of the organization's, and active. */
  async requireActive(organization: Types.ObjectId, vehicleId: string): Promise<VehicleDocument> {
    const vehicle = await this.vehiclesRepository.findOne({ _id: vehicleId, organization });
    if (!vehicle) throw invalid('trips.create.errors.vehicle', 'Vehicle not found');
    if (vehicle.status !== VehicleStatus.ACTIVE) {
      throw invalid(
        'trips.create.errors.vehicleInactive',
        `This vehicle can't be used: its status is ${vehicle.status}`,
      );
    }
    return vehicle;
  }

  exists(organization: Types.ObjectId, vehicleId: string): Promise<boolean> {
    return this.vehiclesRepository.exists({ _id: vehicleId, organization });
  }

  findById(vehicleId: Types.ObjectId): Promise<VehicleDocument | null> {
    return this.vehiclesRepository.findById(vehicleId.toString());
  }

  async findLabels(ids: Types.ObjectId[]): Promise<{ _id: string; label: string }[]> {
    if (!ids.length) return [];
    const vehicles = await this.vehiclesRepository.find({ _id: { $in: ids } }, { label: 1 });
    return vehicles.map(({ _id, label }) => ({ _id: _id.toString(), label }));
  }

  private organizationOf(organizationId: OrganizationId): Promise<OrganizationDocument> {
    return this.organizationsService.getById(requireOrganization(organizationId).toString());
  }

  /** Fleets must describe the vehicle; nobody else can. */
  private profileFields({ organizationType }: OrganizationDocument, fleet: FleetProfileDto | null): Partial<Vehicle> {
    const isFleet = organizationType === OrganizationTypes.FLEET_COMPANY;
    if (isFleet !== !!fleet) throw invalid('org.vehicles.errors.fleetOnly', 'Only fleets have a fleet profile');
    if (!fleet) return {};
    const { make, payloadKg, approvedForHazmat, status, ...same } = fleet;
    const stored = Object.values(VehicleStatus).find((value) => WEB_STATUS[value] === status)!;
    return { ...same, manufacturer: make, maxLoadKg: payloadKg, hazmatApproved: approvedForHazmat, status: stored };
  }

  private async describe(organization: OrganizationDocument, vehicles: VehicleDocument[]): Promise<VehicleDto[]> {
    const isFleet = organization.organizationType === OrganizationTypes.FLEET_COMPANY;
    const defects =
      isFleet && vehicles.length
        ? await this.defectModel
            .find({ vehicle: { $in: vehicles.map(({ _id }) => _id) }, outcome: null })
            .sort({ createdAt: 1 })
            .populate('driver', 'fullName')
            .lean<OpenDefect[]>()
            .exec()
        : [];
    return vehicles.map((vehicle) => toVehicleDto(vehicle, organization, isFleet, defects));
  }

  /** Turns a unique-index error into a 409 that says which field is taken. */
  private async rejectDuplicates<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
      throw error.keyPattern?.plate
        ? conflict('org.vehicles.errors.plateTaken', 'Another vehicle already has this plate')
        : conflict('org.vehicles.errors.duplicate', 'Another vehicle already has this label');
    }
  }
}

function checkedLabel(label: string | null | undefined): string {
  if (!label || label.length < 2) throw invalid('validation.required', 'The label has at least 2 characters');
  return label;
}
