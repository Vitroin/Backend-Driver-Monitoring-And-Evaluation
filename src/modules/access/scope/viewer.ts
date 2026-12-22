import type { Permission, UserRole } from '@common/enums';
import type { Types } from 'mongoose';

/** Who is asking. A user document fits. What they may do is permissions.ts; whom they may see is AccessService. */
export type Viewer = {
  _id: Types.ObjectId;
  role: UserRole;
  organization?: Types.ObjectId | null;
  permissions?: Permission[];
};
