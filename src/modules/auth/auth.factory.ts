import { Injectable } from '@nestjs/common';
import type { UserDocument } from '@modules/users/user.model';

import { effectivePermissions } from '@modules/access/permissions/permissions';
import { userResponseSchema, type UserResponseDto } from './response';

@Injectable()
export class AuthFactory {
  /** Maps a user to its public shape. Parsing strips everything not in the schema (password hash, security stamp, ...). */
  toUserResponse(user: UserDocument, organization: UserResponseDto['organization']): UserResponseDto {
    return userResponseSchema.parse({
      ...user.toObject(),
      createdAt: (user.get('createdAt') as Date).toISOString(),
      permissions: effectivePermissions(user), // an owner's come from their role
      organization,
    });
  }
}
