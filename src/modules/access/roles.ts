import { UserRole } from '@common/enums';

// Role lists for @AllowedRoles. They only decide who may call a route; which data each caller then sees is
// decided by permissions (permissions.ts) and the driver scope (AccessService).

// Roles that can be offered TRIPS_VIEW, plus drivers for their own data. Insurance roles are never offered it.
export const TRIP_VIEWERS = [
  UserRole.DRIVER,
  UserRole.DRIVER_INSTRUCTOR,
  UserRole.SCHOOL_ADMINISTRATOR,
  UserRole.FLEET_ANALYST,
  UserRole.FLEET_MANAGER,
];

// Staff of organizations with a driver registry. Insurance roles are left out: insurers have no registry
// and never see trips. Drivers are left out: they only have themselves ("me").
export const DRIVER_LIST_VIEWERS = [
  UserRole.DRIVER_INSTRUCTOR,
  UserRole.SCHOOL_ADMINISTRATOR,
  UserRole.FLEET_ANALYST,
  UserRole.FLEET_MANAGER,
];
