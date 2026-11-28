import type { Permission, UserRole } from '@common/enums';
import type { Types } from 'mongoose';

// Who is asking for a trip. A user document fits. The access rule itself is DriverScope (supervision/driver-scope.ts).
export type TripViewer = {
  _id: Types.ObjectId;
  role: UserRole;
  organization?: Types.ObjectId | null;
  permissions?: Permission[];
};
