import { Language, UserRole, UserStatus } from '@common/enums';
import type { UserDocument } from '@modules/users/user.model';
import { Types } from 'mongoose';

/** An active driver, as the guards and services see one. Override what the test is about. */
export function buildUser(overrides: Partial<UserDocument> = {}): UserDocument {
  const _id = overrides._id ?? new Types.ObjectId();
  return {
    _id,
    id: _id.toString(),
    username: 'youssef-nabil-k3x9q',
    fullName: 'Youssef Nabil',
    email: 'youssef@example.com',
    role: UserRole.DRIVER,
    permissions: [],
    status: UserStatus.ACTIVE,
    organization: new Types.ObjectId(),
    securityStamp: new Types.ObjectId(),
    mustChangePassword: false,
    language: Language.ENGLISH,
    ...overrides,
  } as UserDocument;
}
