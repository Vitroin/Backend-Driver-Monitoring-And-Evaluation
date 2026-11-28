import { UserRole } from '@common/enums';
import { Injectable } from '@nestjs/common';
import { DriverScope, ScopeViewer } from './driver-scope';
import { SupervisionRepository } from './supervision.repository';

const OWNERS = new Set<UserRole>([UserRole.SCHOOL_ADMINISTRATOR, UserRole.FLEET_MANAGER]);
const EMPLOYEES = new Set<UserRole>([UserRole.DRIVER_INSTRUCTOR, UserRole.FLEET_ANALYST]);

export const TRIP_VIEWER_ROLES: UserRole[] = [UserRole.DRIVER, ...OWNERS, ...EMPLOYEES];

@Injectable()
export class DriverScopeService {
  constructor(private readonly supervisionRepository: SupervisionRepository) {}
  async resolve(viewer: ScopeViewer): Promise<DriverScope> {
    const { _id, role, organization } = viewer;
    if (role === UserRole.SUPER_ADMIN || !organization) return { kind: 'none' };
    if (role === UserRole.DRIVER) return { kind: 'drivers', organization, drivers: [_id] };
    if (OWNERS.has(role)) return { kind: 'organization', organization };
    if (EMPLOYEES.has(role)) {
      // Until permissions exist, every instructor / fleet analyst sees only the drivers assigned to them.
      // Later, an employee with DRIVERS_VIEW gets { kind: 'organization', organization } here.
      const drivers = await this.supervisionRepository.findDriverIds(_id, organization);
      return { kind: 'drivers', drivers, organization };
    }
    return { kind: 'none'} //insurance owners and analysts
  }
}
