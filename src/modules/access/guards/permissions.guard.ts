import { AuthenticatedRequest } from '@common';
import { Reflector } from '@nestjs/core';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { effectivePermissions } from '../permissions';
import { RequiredPermissions } from './require-permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride(RequiredPermissions, [context.getHandler(), context.getClass()]);
    if (!required?.length) return true;
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
    if (!user) throw new UnauthorizedException('Authorization token is required');
    const held = effectivePermissions(user);
    const missing = required.some((p) => !held.includes(p));
    if (missing) throw new ForbiddenException('You are not allowed to do this');
    return true;
  }
}
