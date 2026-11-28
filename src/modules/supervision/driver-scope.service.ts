import { Permission, UserRole } from '@common/enums';
import { Injectable } from '@nestjs/common';
import { DriverScope } from './driver-scope';
import { SupervisionRepository } from './supervision.repository';
import { TripViewer } from '@modules/trips/helpers';
import { effectivePermissions } from '@modules/organizations/permissions';

export type ScopeViewer = TripViewer & { permissions?: Permission[] };

@Injectable()
export class DriverScopeService {
  constructor(private readonly supervisionRepository: SupervisionRepository) {}

  async resolve(viewer: ScopeViewer): Promise<DriverScope> {
    if (!viewer.organization || viewer.role === UserRole.SUPER_ADMIN) return { kind: 'none' };
    if (viewer.role === UserRole.DRIVER) {
      return { kind: 'drivers', drivers: [viewer._id], organization: viewer.organization };
    }
    if (effectivePermissions(viewer).includes(Permission.DRIVERS_VIEW)) {
      return { kind: 'organization', organization: viewer.organization };
    }
    const drivers = await this.supervisionRepository.findDriverIds(viewer._id, viewer.organization);
    return { kind: 'drivers', drivers, organization: viewer.organization };
  }
}