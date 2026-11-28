import { UserRole } from '@common/enums';
import { Types } from 'mongoose';

/** Who is asking. A user document fits. */
export type ScopeViewer = {
  _id: Types.ObjectId;
  role: UserRole;
  organization?: Types.ObjectId | null;
};

export type DriverScope =
  | { kind: 'none' } // nobody's: super admins, insurers
  | { kind: 'organization'; organization: Types.ObjectId }
  | { kind: 'drivers'; organization: Types.ObjectId; drivers: Types.ObjectId[] }; // driver themself, an employee their assigned driver

// Anything that belongs to one driver of one organization: a trip, an incident
export type DriverOwned = {
  driver: Types.ObjectId;
  organization: Types.ObjectId;
};

// For one document that is already loaded
// Used for (GET /trips/:id/...)
export function scopeAllows(scope: DriverScope, doc: DriverOwned): boolean {
  if (scope.kind === 'none') return false;
  if (!doc.organization.equals(scope.organization)) return false;
  return scope.kind === 'organization' || scope.drivers.some((driver) => driver.equals(doc.driver));
}

export function scopeMatch(scope: DriverScope, driverId?: Types.ObjectId): Record<string, unknown> {
  if (scope.kind === 'none') return { driver: { $in: [] } }; // matches nothing
  const match: Record<string, unknown> = { organization: scope.organization };
  if (scope.kind === 'drivers') match.driver = { $in: scope.drivers };
  if (driverId) {
    const allowed = scope.kind === 'organization' || scope.drivers.some((d) => d.equals(driverId));
    match.driver = allowed ? driverId : { $in: [] };
  }
  return match;
}
