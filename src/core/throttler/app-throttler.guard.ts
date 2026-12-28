import { IS_PUBLIC_KEY } from '@common/decorators';
import { type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { minutes, ThrottlerGuard, type ThrottlerModuleOptions, type ThrottlerRequest } from '@nestjs/throttler';
import type { Socket } from 'socket.io';

const PER_ADDRESS = 'address';

/**
 * Per minute and route: 60 requests per user (@Throttle changes it for one route), and on public routes also 60 per
 * address, so nobody can guess the passwords of many accounts.
 */
export const THROTTLE_LIMITS: ThrottlerModuleOptions = [
  { name: 'default', ttl: minutes(1), limit: 60 },
  { name: PER_ADDRESS, ttl: minutes(1), limit: 60 },
];

type Request = {
  ip: string;
  headers: { authorization?: string };
  body?: { username?: unknown; refreshToken?: unknown };
};

/**
 * The global rate limit, for HTTP requests and socket messages. It counts per user, because a school or a company
 * often shares one address: by the signed-in user, or on public routes by address and the username or refresh token in the request.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  @Inject(JwtService) private readonly jwtService: JwtService;

  protected override handleRequest(request: ThrottlerRequest): Promise<boolean> {
    if (request.throttler.name !== PER_ADDRESS) return super.handleRequest(request);
    if (!this.isPublic(request.context)) return Promise.resolve(true);
    return super.handleRequest({ ...request, getTracker: (req) => super.getTracker(req) });
  }

  protected override async getTracker(req: Request, context?: ExecutionContext): Promise<string> {
    const address = await super.getTracker(req);
    if (context && this.isPublic(context)) {
      const { username, refreshToken } = req.body ?? {};
      if (typeof username === 'string') return `${address} ${username.trim().toLowerCase()}`;
      return typeof refreshToken === 'string' ? `${address} ${refreshToken}` : address;
    }
    return this.userOf(req.headers.authorization) ?? address;
  }

  /** The library only knows HTTP: for a socket message it would take the payload for the response. */
  protected override getRequestResponse(context: ExecutionContext) {
    if (context.getType() !== 'ws') return super.getRequestResponse(context);
    const client = context.switchToWs().getClient<Socket & Pick<Request, 'headers'>>();
    // `headers` has the connection's token (useHandshakeToken). A message has no response headers to write to
    return { req: { ip: client.handshake.address, headers: client.headers ?? {} }, res: {} };
  }

  private isPublic(context: ExecutionContext): boolean {
    return !!this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
  }

  /** This runs before AuthenticationGuard. The signature is checked, so nobody gets a new limit by making up a token. */
  private userOf(authorization: string | undefined): string | null {
    try {
      const { userId } = this.jwtService.verify<{ userId?: string }>(authorization?.replace(/^Bearer\s+/i, '') ?? '');
      return userId ? `user ${userId}` : null;
    } catch {
      return null;
    }
  }
}
