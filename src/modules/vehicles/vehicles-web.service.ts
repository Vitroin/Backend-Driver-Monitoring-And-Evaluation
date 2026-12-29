import { DefectArea, VehicleStatus, VehicleType } from '@common/enums';
import { Defect } from '@modules/defects/defect.model';
import type { OrganizationDocument } from '@modules/organizations/organization.model';
import { OrganizationTypes } from '@modules/organizations/organizations.enum';
import { OrganizationsService } from '@modules/organizations/organizations.service';
import { requireOrganization } from '@modules/organizations/require-organization';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { VehicleResponseDto } from './response';

type OpenDefect = Pick<Defect, 'vehicle' | 'area' | 'note' | 'createdAt'> & {
  _id: Types.ObjectId;
  driver: { _id: Types.ObjectId; fullName: string } | null;
};

const STATUSES: Record<VehicleStatus, string> = {
  [VehicleStatus.ACTIVE]: 'ACTIVE',
  [VehicleStatus.MAINTENANCE]: 'IN_MAINTENANCE',
  [VehicleStatus.RETIRED]: 'RETIRED',
};
const CLASSES: Partial<Record<string, string>> = {
  [VehicleType.CAR]: 'CAR',
  [VehicleType.TRUCK]: 'LIGHT_TRUCK',
  [VehicleType.BUS]: 'BUS',
};
// The web app has no engine or body
const AREAS: DefectArea[] = [DefectArea.BRAKES, DefectArea.TYRES, DefectArea.LIGHTS, DefectArea.STEERING];
const NO_CALIBRATION = { wheelCircumferenceM: 0, pulsesPerRevolution: 0, imuMounting: '' };

/** Vehicles in the shape of the web app's VehicleDto. */
@Injectable()
export class VehiclesWebService {
  constructor(
    private readonly organizationsService: OrganizationsService,
    // Read only: DefectsModule imports this one
    @InjectModel(Defect.name) private readonly defectModel: Model<Defect>,
  ) {}

  async describe(organizationId: Types.ObjectId | null | undefined, vehicles: VehicleResponseDto[]) {
    const organization = await this.organizationsService.getById(requireOrganization(organizationId).toString());
    const isFleet = organization.organizationType === OrganizationTypes.FLEET_COMPANY;
    const defects = isFleet && vehicles.length ? await this.openDefects(organization._id) : [];
    return vehicles.map((vehicle) => toVehicleDto(vehicle, organization, isFleet, defects));
  }

  private openDefects(organization: Types.ObjectId): Promise<OpenDefect[]> {
    return this.defectModel
      .find({ organization, outcome: null })
      .sort({ createdAt: 1 })
      .populate('driver', 'fullName')
      .lean<OpenDefect[]>()
      .exec();
  }
}

function toVehicleDto(
  vehicle: VehicleResponseDto,
  organization: OrganizationDocument,
  isFleet: boolean,
  defects: OpenDefect[],
) {
  return {
    _id: vehicle._id,
    organization: { _id: organization._id.toString(), name: organization.name },
    label: vehicle.label,
    type: vehicle.type ?? '',
    device: null, // devices aren't registered here yet
    calibration: vehicle.calibration ?? NO_CALIBRATION,
    fleet: isFleet
      ? {
          plate: vehicle.plate ?? '',
          vehicleClass: CLASSES[vehicle.type ?? ''] ?? 'VAN',
          make: vehicle.manufacturer,
          model: vehicle.model,
          year: vehicle.year,
          vin: null,
          payloadKg: vehicle.maxLoadKg,
          approvedForHazmat: vehicle.hazmatApproved,
          speedLimitKmh: vehicle.speedLimitKmh,
          status: STATUSES[vehicle.status],
          registrationExpiresOn: vehicle.registrationExpiresOn,
          insuranceExpiresOn: vehicle.insuranceExpiresOn,
        }
      : null,
    openDefects: defects
      .filter((defect) => defect.vehicle.toString() === vehicle._id)
      .map(({ _id, area, note, driver, createdAt }) => ({
        _id: _id.toString(),
        area: AREAS.includes(area) ? area.toUpperCase() : 'OTHER',
        note,
        reportedBy: { _id: driver?._id.toString() ?? '', name: driver?.fullName ?? '—' },
        reportedAt: createdAt.toISOString(),
      })),
    createdAt: vehicle.createdAt,
  };
}
