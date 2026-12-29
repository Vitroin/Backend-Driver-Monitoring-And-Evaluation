import { ComplianceFlag, VehicleStatus } from '@common/enums';
import { egyptDay } from '@common/types';
import type { User } from '@modules/users/user.model';
import type { Vehicle } from '@modules/vehicles/vehicle.model';
import type { Trip } from '../trips.model';

/**
 * The fleet rules a trip broke, judged on the trip's own date, so changing a vehicle or a driver later never rewrites
 * history. Flags never block a trip; they go to the managers. Dates nobody entered are not checked.
 */
export function complianceFlags(
  trip: Pick<Trip, 'startedAt' | 'declaration'>,
  vehicle: Pick<
    Vehicle,
    'maxLoadKg' | 'hazmatApproved' | 'registrationExpiresOn' | 'insuranceExpiresOn' | 'status'
  > | null,
  driver: Pick<User, 'licenseExpiresOn' | 'hazmatQualified'> | null,
): ComplianceFlag[] {
  const day = egyptDay(trip.startedAt);
  const expired = (date: string | null | undefined) => !!date && date < day;
  const { hazmat, weightKg } = trip.declaration ?? { hazmat: false, weightKg: null };
  const rules: [boolean, ComplianceFlag][] = [
    [!!weightKg && !!vehicle?.maxLoadKg && weightKg > vehicle.maxLoadKg, ComplianceFlag.OVERWEIGHT],
    [hazmat && !!vehicle && !vehicle.hazmatApproved, ComplianceFlag.HAZMAT_VEHICLE],
    [hazmat && !!driver && !driver.hazmatQualified, ComplianceFlag.HAZMAT_DRIVER],
    [expired(driver?.licenseExpiresOn), ComplianceFlag.LICENSE_EXPIRED],
    [expired(vehicle?.registrationExpiresOn), ComplianceFlag.REGISTRATION_EXPIRED],
    [expired(vehicle?.insuranceExpiresOn), ComplianceFlag.INSURANCE_EXPIRED],
    [!!vehicle && vehicle.status !== VehicleStatus.ACTIVE, ComplianceFlag.VEHICLE_NOT_ACTIVE],
  ];
  return rules.filter(([broken]) => broken).map(([, flag]) => flag);
}
