import { Permission } from '@common/enums';
import { Reflector } from '@nestjs/core';

export const RequiredPermissions = Reflector.createDecorator<Permission[]>();