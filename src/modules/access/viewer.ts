import { Permission, UserRole } from '@common/enums';
import type { Types } from 'mongoose';

// Who is asking for a trip. A user document fits. The access rule itself is DriverScope (supervision/driver-scope.ts).
export type TripViewer = {
  _id: Types.ObjectId;
  role: UserRole;
  organization?: Types.ObjectId | null;
  permissions?: Permission[];
};

// Roles that can be offered TRIPS_VIEW (plus drivers, for their own data). Which trips or drivers they actually
// see is decided in TripsService (TRIPS_VIEW + DriverScope); insurance roles are never offered it.
export const TRIP_VIEWERS = [
  UserRole.DRIVER,
  UserRole.DRIVER_INSTRUCTOR,
  UserRole.SCHOOL_ADMINISTRATOR,
  UserRole.FLEET_ANALYST,
  UserRole.FLEET_MANAGER,
];
