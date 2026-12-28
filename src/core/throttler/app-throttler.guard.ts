import { type ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Socket } from 'socket.io';

/**
 * The global rate limit, for HTTP requests and socket messages. The library's guard only knows HTTP: for a socket
 * message it takes the payload for the response, which crashes on `null`, and finds no IP, so all clients would
 * share one limit.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override getRequestResponse(context: ExecutionContext) {
    if (context.getType() !== 'ws') return super.getRequestResponse(context);
    const { address, headers } = context.switchToWs().getClient<Socket>().handshake;
    // A message has no response headers to write the limit to
    return { req: { ip: address, headers }, res: {} };
  }
}
