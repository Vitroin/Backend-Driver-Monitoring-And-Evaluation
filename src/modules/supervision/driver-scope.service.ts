import { Permission, UserRole } from '@common/enums';
import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { DriverScope } from './driver-scope';
import { SupervisionRepository } from './supervision.repository';
import { TripViewer } from '@modules/trips/helpers';
import { effectivePermissions } from '@modules/organizations/permissions';
import { UsersService } from '@modules/users/users.service';

export type ScopeViewer = TripViewer & { permissions?: Permission[] };

@Injectable()
export class DriverScopeService {
  constructor(
    private readonly supervisionRepository: SupervisionRepository,
    private readonly usersService: UsersService,
  ) {}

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

  /** Is this driver inside the viewer's scope? For a whole-organization scope, the id must be a driver of that organization. */
  async canSeeDriver(viewer: ScopeViewer, driverId: Types.ObjectId): Promise<boolean> {
    const scope = await this.resolve(viewer);
    if (scope.kind === 'none') return false;
    if (scope.kind === 'drivers') return scope.drivers.some((d) => d.equals(driverId));
    const driver = await this.usersService.findDriverInOrganization(driverId.toString(), scope.organization.toString());
    return driver !== null;
  }
}
