import { NotFoundException } from '@nestjs/common';
import type { Types } from 'mongoose';

/** The caller's organization id. The super admin has none, so they get a 404 instead of a crash. */
export function requireOrganization(organizationId: Types.ObjectId | null | undefined): Types.ObjectId {
  if (!organizationId) throw new NotFoundException('Organization not found');
  return organizationId;
}
