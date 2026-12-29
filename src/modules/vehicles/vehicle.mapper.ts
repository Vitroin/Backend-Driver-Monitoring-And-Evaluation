import { DefectArea, VehicleClass, VehicleStatus } from '@common/enums';
import type { Defect } from '@modules/defects/defect.model';
import type { OrganizationDocument } from '@modules/organizations/organization.model';
import type { Types } from 'mongoose';
import type { WEB_VEHICLE_STATUSES } from './dtos';
import type { VehicleDocument } from './vehicle.model';

export type OpenDefect = Pick<Defect, 'vehicle' | 'area' | 'note' | 'createdAt'> & {
  _id: Types.ObjectId;
  driver: { _id: Types.ObjectId; fullName: string } | null;
};

export const WEB_STATUS: Record<VehicleStatus, (typeof WEB_VEHICLE_STATUSES)[number]> = {
  [VehicleStatus.ACTIVE]: 'ACTIVE',
  [VehicleStatus.MAINTENANCE]: 'IN_MAINTENANCE',
  [VehicleStatus.OUT_OF_SERVICE]: 'OUT_OF_SERVICE',
  [VehicleStatus.RETIRED]: 'RETIRED',
};
const WEB_AREAS = ['BRAKES', 'TYRES', 'LIGHTS', 'STEERING'];
const NO_CALIBRATION = { wheelCircumferenceM: 0, pulsesPerRevolution: 0, imuMounting: '' };

/** The web app has no engine or body. */
export const toWebArea = (area: DefectArea): string =>
  WEB_AREAS.includes(area.toUpperCase()) ? area.toUpperCase() : 'OTHER';

/** The web app's VehicleDto. */
export function toVehicleDto(
  vehicle: VehicleDocument,
  organization: OrganizationDocument,
  isFleet: boolean,
  defects: OpenDefect[],
) {
  const { calibration } = vehicle;
  return {
    _id: vehicle._id.toString(),
    organization: { _id: organization._id.toString(), name: organization.name },
    label: vehicle.label,
    type: vehicle.type ?? '',
    device: null, // units for the car don't exist yet: drivers record with their phone
    calibration: calibration
      ? {
          wheelCircumferenceM: calibration.wheelCircumferenceM,
          pulsesPerRevolution: calibration.pulsesPerRevolution,
          imuMounting: calibration.imuMounting,
        }
      : NO_CALIBRATION,
    fleet: isFleet
      ? {
          plate: vehicle.plate ?? '',
          vehicleClass: vehicle.vehicleClass ?? VehicleClass.VAN,
          make: vehicle.manufacturer,
          model: vehicle.model,
          year: vehicle.year,
          vin: vehicle.vin,
          payloadKg: vehicle.maxLoadKg,
          approvedForHazmat: vehicle.hazmatApproved,
          speedLimitKmh: vehicle.speedLimitKmh,
          status: WEB_STATUS[vehicle.status],
          registrationExpiresOn: vehicle.registrationExpiresOn,
          insuranceExpiresOn: vehicle.insuranceExpiresOn,
        }
      : null,
    openDefects: defects
      .filter((defect) => defect.vehicle.equals(vehicle._id))
      .map(({ _id, area, note, driver, createdAt }) => ({
        _id: _id.toString(),
        area: toWebArea(area),
        note: note || null,
        reportedBy: { _id: driver?._id.toString() ?? '', name: driver?.fullName ?? '—' },
        reportedAt: createdAt.toISOString(),
      })),
    createdAt: vehicle.createdAt.toISOString(),
  };
}
export type VehicleDto = ReturnType<typeof toVehicleDto>;
