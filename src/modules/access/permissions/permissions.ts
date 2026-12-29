import { Permission, UserRole } from '@common/enums';
// Only the enum (a plain value), never OrganizationsModule: AccessModule must not depend on the modules that use it
import { OrganizationTypes } from '@modules/organizations/organizations.enum';

const { DRIVING_SCHOOL, FLEET_COMPANY, INSURANCE_COMPANY } = OrganizationTypes;

/// The permissions each organization type offers. Staff can only hold these, and owners hold all of them.
export const PERMISSIONS_OFFERED: Record<OrganizationTypes, readonly Permission[]> = {
  [DRIVING_SCHOOL]: [
    Permission.DRIVERS_VIEW,
    Permission.DRIVERS_MANAGE,
    Permission.TRIPS_VIEW,
    Permission.TRIPS_MANAGE,
    Permission.EVALUATIONS_MANAGE,
    Permission.VEHICLES_MANAGE,
    Permission.EMPLOYEES_MANAGE,
    Permission.SETTINGS_MANAGE,
  ],
  [FLEET_COMPANY]: [
    Permission.DRIVERS_VIEW,
    Permission.DRIVERS_MANAGE,
    Permission.TRIPS_VIEW,
    Permission.TRIPS_MANAGE,
    Permission.INCIDENTS_MANAGE,
    Permission.VEHICLES_MANAGE,
    Permission.EMPLOYEES_MANAGE,
    Permission.SETTINGS_MANAGE,
  ],
  [INSURANCE_COMPANY]: [
    Permission.DRIVERS_VIEW,
    Permission.DRIVERS_MANAGE,
    Permission.CLAIMS_MANAGE,
    Permission.EMPLOYEES_MANAGE,
    Permission.SETTINGS_MANAGE,
  ],
};

// The permissions that imply others, e.g. DRIVERS_MANAGE implies DRIVERS_VIEW.
// This is used to normalize the stored permissions and to check access.
const IMPLIES: Partial<Record<Permission, Permission[]>> = {
  [Permission.DRIVERS_MANAGE]: [Permission.DRIVERS_VIEW],
  [Permission.TRIPS_MANAGE]: [Permission.TRIPS_VIEW],
  [Permission.EVALUATIONS_MANAGE]: [Permission.TRIPS_VIEW],
  [Permission.INCIDENTS_MANAGE]: [Permission.TRIPS_VIEW],
};

// Owner role → the organization type it owns
const OWNER_TYPE: Partial<Record<UserRole, OrganizationTypes>> = {
  [UserRole.SCHOOL_ADMINISTRATOR]: OrganizationTypes.DRIVING_SCHOOL,
  [UserRole.FLEET_MANAGER]: OrganizationTypes.FLEET_COMPANY,
  [UserRole.INSURANCE_MANAGER]: OrganizationTypes.INSURANCE_COMPANY,
};

/** Drops permissions this organization type doesn't offer, then adds the ones the rest imply. */
export function normalizePermissions(requested: Permission[], type: OrganizationTypes): Permission[] {
  const allowed = requested.filter((permission) => PERMISSIONS_OFFERED[type].includes(permission));
  const implied = allowed.flatMap((permission) => IMPLIES[permission] ?? []);
  return [...new Set([...allowed, ...implied])]; // no duplicates
}

/** Owners hold every permission their type offers; drivers and the admin hold none; employees hold what's stored. */
export function effectivePermissions({role,permissions,}: {
  role: UserRole;
  permissions?: Permission[];
}): Permission[] {
  const ownedType = OWNER_TYPE[role];
  if (ownedType) return [...PERMISSIONS_OFFERED[ownedType]];
  if ([UserRole.DRIVER, UserRole.INDEPENDENT_DRIVER, UserRole.SUPER_ADMIN].includes(role)) return [];
  return permissions ?? [];
}

/** Drivers always see their own trips; staff need TRIPS_VIEW (which trips is then up to the driver scope). */
export function canViewTrips(user: { role: UserRole; permissions?: Permission[] }): boolean {
  return user.role === UserRole.DRIVER || effectivePermissions(user).includes(Permission.TRIPS_VIEW);
}
