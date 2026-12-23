import { egyptDay } from '@common/types';
import type { User } from '@modules/users/user.model';
import type { Vehicle } from '@modules/vehicles/vehicle.model';
import type { TripCargo } from '../trips.model';

type PlannedDrive = {
  driver: Pick<User, 'licenseExpiresOn' | 'hazmatQualified'>;
  vehicle: Pick<Vehicle, 'registrationExpiresOn' | 'insuranceExpiresOn' | 'maxLoadKg' | 'hazmatApproved'>;
  cargo: TripCargo | null;
  startedAt: Date;
};

/**
 * Why this driver and vehicle may not do this trip; empty when they may. Details nobody entered (an expiry date,
 * a maximum load) don't block it. Hazardous goods do need an explicit approval of both.
 */
export function safetyProblems({ driver, vehicle, cargo, startedAt }: PlannedDrive): string[] {
  const day = egyptDay(startedAt);
  const expired = (expiresOn: string | null) => !!expiresOn && expiresOn < day;

  const problems: [boolean, string][] = [
    [expired(driver.licenseExpiresOn), "The driver's license will have expired"],
    [expired(vehicle.registrationExpiresOn), "The vehicle's registration will have expired"],
    [expired(vehicle.insuranceExpiresOn), "The vehicle's insurance will have expired"],
    [
      !!cargo?.weightKg && !!vehicle.maxLoadKg && cargo.weightKg > vehicle.maxLoadKg,
      `The cargo is over the vehicle's maximum load of ${vehicle.maxLoadKg} kg`,
    ],
    [!!cargo?.hazardous && !vehicle.hazmatApproved, 'The vehicle is not approved for hazardous goods'],
    [!!cargo?.hazardous && !driver.hazmatQualified, 'The driver is not qualified for hazardous goods'],
  ];
  return problems.filter(([applies]) => applies).map(([, message]) => message);
}
