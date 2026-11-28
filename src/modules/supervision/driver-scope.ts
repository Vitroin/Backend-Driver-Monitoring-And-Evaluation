import { Types } from 'mongoose';

export type DriverScope =
  | { kind: 'none' } // sees no one
  | { kind: 'organization'; organization: Types.ObjectId } // sees every driver in the organization
  | { kind: 'drivers'; organization: Types.ObjectId; drivers: Types.ObjectId[] }; // sees only these drivers

/** A MongoDB filter that matches only what this scope may see. */
export function scopeMatch(scope: DriverScope): Record<string, unknown> {
  if (scope.kind === 'none') {
    return { _id: { $in: [] } }; // matches nothing
  }
  if (scope.kind === 'organization') {
    return { organization: scope.organization };
  }
  return { organization: scope.organization, driver: { $in: scope.drivers } };
}

/** Is this row (trip, incident...) visible in this scope? */
export function inScope(scope: DriverScope, row: { driver: Types.ObjectId; organization: Types.ObjectId }): boolean {
  if (scope.kind === 'none') return false;
  if (!row.organization.equals(scope.organization)) return false;
  if (scope.kind === 'organization') return true;
  return scope.drivers.some((d) => d.equals(row.driver));
}
