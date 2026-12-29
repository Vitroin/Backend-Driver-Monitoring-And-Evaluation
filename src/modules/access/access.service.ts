import { forbidden } from '@common/errors';
import { Permission, UserRole } from '@common/enums';
import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
// The supervisions collection belongs to SupervisionModule; AccessModule only reads it to work out a scope
import { SupervisionRepository } from '@modules/supervision/supervision.repository';
import { UsersService } from '@modules/users/users.service';
import { effectivePermissions } from './permissions';
import { DriverScope, type Viewer } from './scope';

/** Whom a viewer may see: the driver scope, and whether one driver is inside it. */
@Injectable()
export class AccessService {
  constructor(
    private readonly supervisionRepository: SupervisionRepository,
    private readonly usersService: UsersService,
  ) {}

  async resolveScope(viewer: Viewer): Promise<DriverScope> {
    if (!viewer.organization || viewer.role === UserRole.SUPER_ADMIN) return { kind: 'none' };
    // Drivers always see their own trips; staff need DRIVERS_VIEW (which drivers is then up to the supervision scope).
    if (viewer.role === UserRole.DRIVER) {
      return { kind: 'drivers', drivers: [viewer._id], organization: viewer.organization };
    }
    if (effectivePermissions(viewer).includes(Permission.DRIVERS_VIEW)) {
      return { kind: 'organization', organization: viewer.organization };
    }
    const drivers = await this.supervisionRepository.findDriverIds(viewer._id, viewer.organization);
    return { kind: 'drivers', drivers, organization: viewer.organization };
  }

  /** Who looks after whom in the organization. */
  findAssignments(organization: Types.ObjectId): Promise<{ driver: Types.ObjectId; supervisor: Types.ObjectId }[]> {
    return this.supervisionRepository.findAssignments(organization);
  }

  /** The drivers assigned to this manager in the organization. */
  findAssignedDrivers(manager: Types.ObjectId, organization: Types.ObjectId): Promise<Types.ObjectId[]> {
    return this.supervisionRepository.findDriverIds(manager, organization);
  }

  /**
   * The viewer's scope, narrowed to the drivers assigned to one manager (or to the owner). Everyone may ask for their
   * own; someone else's needs DRIVERS_VIEW.
   */
  async resolveManagerScope(viewer: Viewer, managerId?: string): Promise<DriverScope> {
    const scope = await this.resolveScope(viewer);
    if (!managerId || scope.kind === 'none') return scope;
    if (!viewer._id.equals(managerId)) {
      const manager = await this.usersService.findById(managerId);
      const isManager =
        manager?.organization?.equals(scope.organization) &&
        [UserRole.FLEET_ANALYST, UserRole.FLEET_MANAGER].includes(manager.role);
      if (scope.kind !== 'organization' || !isManager) throw forbidden('You cannot see this manager’s drivers');
    }
    const drivers = await this.findAssignedDrivers(new Types.ObjectId(managerId), scope.organization);
    return { kind: 'drivers', organization: scope.organization, drivers };
  }

  /** Is this driver inside the viewer's scope? For a whole-organization scope, the id must be a driver of that organization. */
  async canSeeDriver(viewer: Viewer, driverId: Types.ObjectId): Promise<boolean> {
    const scope = await this.resolveScope(viewer);
    if (scope.kind === 'none') return false;
    if (scope.kind === 'drivers') return scope.drivers.some((d) => d.equals(driverId));
    const driver = await this.usersService.findDriverInOrganization(driverId.toString(), scope.organization.toString());
    return driver !== null;
  }
}
