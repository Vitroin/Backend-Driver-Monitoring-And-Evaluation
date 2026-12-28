import { Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { IncomingMessage } from 'node:http';
import type { TLSSocket } from 'node:tls';
import type { ServerOptions } from 'socket.io';

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/**
 * Socket.IO for encrypted connections only (wss). An unencrypted one is refused while connecting, before the client
 * sends its access token. The same computer is the exception, for development: nothing goes over a network there.
 */
export class SecureIoAdapter extends IoAdapter {
  protected override readonly logger = new Logger(SecureIoAdapter.name);

  override createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      allowRequest: (request, answer) => {
        const secure = isSecure(request);
        if (!secure) this.logger.warn('Refused an unencrypted socket connection');
        answer(secure ? null : 'Use an encrypted connection (wss)', secure);
      },
    } as ServerOptions);
  }
}

/** TLS normally ends at the proxy in front of the API, which says so in X-Forwarded-Proto. */
export function isSecure({ socket, headers }: IncomingMessage): boolean {
  if ((socket as TLSSocket).encrypted) return true;
  const forwarded = headers['x-forwarded-proto'];
  // One value per proxy, the client's own connection first
  if (forwarded) return String(forwarded).split(',')[0].trim() === 'https' || isLocal(headers.host);
  return isLocal(headers.host);
}

const isLocal = (host: string | undefined) => LOCAL_HOST.test(host ?? '');
