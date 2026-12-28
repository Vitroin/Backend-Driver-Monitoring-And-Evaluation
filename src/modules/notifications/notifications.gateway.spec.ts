import type { ExecutionContext } from '@nestjs/common';
import { NotificationsGateway } from './notifications.gateway';

describe('NotificationsGateway', () => {
  const service = {
    findAllUserNotifications: vi.fn(),
    findAllUnreadUserNotifications: vi.fn(),
    markNotificationAsRead: vi.fn(),
    markAllNotificationsAsReadForUser: vi.fn(),
  };
  const gateway = new NotificationsGateway(service as never);

  it('passes on the logged-in user, so nobody reads or marks for someone else', () => {
    gateway.findAll('user');
    gateway.findAllUnread('user');
    gateway.markAsRead('notification', 'user');
    gateway.markAllAsRead('user');
    expect(service.findAllUserNotifications).toHaveBeenCalledWith('user');
    expect(service.findAllUnreadUserNotifications).toHaveBeenCalledWith('user');
    expect(service.markNotificationAsRead).toHaveBeenCalledWith('notification', 'user');
    expect(service.markAllNotificationsAsReadForUser).toHaveBeenCalledWith('user');
  });

  describe("the connection's token", () => {
    /** Connects a socket and returns what AuthenticationGuard will read from it. */
    const connect = (handshake: object) => {
      const use = vi.fn();
      gateway.afterInit({ use } as never);
      const socket = { handshake } as unknown as ReturnType<ExecutionContext['switchToWs']>;
      const next = vi.fn();
      use.mock.calls[0][0](socket, next);
      expect(next).toHaveBeenCalledWith();
      return (socket as unknown as { headers: { authorization?: string } }).headers.authorization;
    };

    it('comes from auth.token, or else from the Authorization header', () => {
      expect(connect({ auth: { token: 'Bearer a' }, headers: { authorization: 'Bearer b' } })).toBe('Bearer a');
      expect(connect({ auth: {}, headers: { authorization: 'Bearer b' } })).toBe('Bearer b');
    });

    it('is left out when there is none, so the guard answers 401', () => {
      expect(connect({ auth: { token: { evil: true } }, headers: {} })).toBeUndefined();
    });
  });
});
