import type { Namespace, Server, Socket } from 'socket.io';

/**
 * The global AuthenticationGuard reads `request.headers.authorization` and sets `request.user`, and for a socket
 * message the "request" is the socket. Copying the handshake's token to `socket.headers` lets it check every message
 * like an HTTP request, and @CurrentUser then reads the user it sets on the socket.
 * Clients connect with `io(url, { auth: { token: 'Bearer <accessToken>' } })` or an Authorization header.
 */
export function useHandshakeToken(server: Server | Namespace) {
  server.use((socket, next) => {
    const { auth, headers } = socket.handshake;
    (socket as Socket & { headers: { authorization?: string } }).headers = {
      authorization: typeof auth.token === 'string' ? auth.token : headers.authorization,
    };
    next();
  });
}
