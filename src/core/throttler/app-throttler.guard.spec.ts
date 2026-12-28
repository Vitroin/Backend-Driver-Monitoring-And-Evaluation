import { Public } from '@common/decorators';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Throttle, ThrottlerException, ThrottlerStorageService } from '@nestjs/throttler';
import { AppThrottlerGuard } from './app-throttler.guard';

class Routes {
  private() {}
  @Public()
  login() {}
  @Public()
  @Throttle({ address: { limit: 100, ttl: 60_000 } })
  refresh() {}
}
const jwt = new JwtService({ secret: 'secret' });
const tokenOf = (userId: string) => `Bearer ${jwt.sign({ userId })}`;

describe('AppThrottlerGuard', () => {
  let guard: AppThrottlerGuard;
  let storage: ThrottlerStorageService;

  const context = (type: string, handler: () => void, args: unknown[]) =>
    ({
      getType: () => type,
      getClass: () => Routes,
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => args[0], getResponse: () => args[1] }),
      switchToWs: () => ({ getClient: () => args[0], getData: () => args[1] }),
    }) as unknown as ExecutionContext;
  const { private: privateRoute, login, refresh } = Routes.prototype;

  const request = (ip: string, authorization?: string) =>
    guard.canActivate(context('http', privateRoute, [{ ip, headers: { authorization } }, {}]));
  const signIn = (ip: string, username?: unknown) =>
    guard.canActivate(context('http', login, [{ ip, headers: {}, body: { username } }, {}]));
  const message = (address: string, payload: unknown, authorization?: string) =>
    guard.canActivate(context('ws', privateRoute, [{ handshake: { address }, headers: { authorization } }, payload]));

  beforeEach(async () => {
    storage = new ThrottlerStorageService();
    const limits = [
      { name: 'default', ttl: 60_000, limit: 2 },
      { name: 'address', ttl: 60_000, limit: 5 },
    ];
    guard = new AppThrottlerGuard(limits, storage, new Reflector());
    Object.assign(guard, { jwtService: jwt });
    await guard.onModuleInit();
  });
  afterEach(() => storage.onApplicationShutdown());

  describe('signed in', () => {
    it('counts per user, so people behind one address do not block each other', async () => {
      for (const user of ['a', 'b', 'c', 'd']) {
        await request('10.0.0.1', tokenOf(user));
        await request('10.0.0.1', tokenOf(user));
      }
      await expect(request('10.0.0.1', tokenOf('a'))).rejects.toThrow(ThrottlerException);
    });

    it('gives a user no second limit for a second address', async () => {
      await request('10.0.0.1', tokenOf('a'));
      await request('10.0.0.2', tokenOf('a'));
      await expect(request('10.0.0.3', tokenOf('a'))).rejects.toThrow(ThrottlerException);
    });

    it('counts made-up tokens by address', async () => {
      const forged = (userId: string) => `Bearer ${new JwtService({ secret: 'guess' }).sign({ userId })}`;
      await request('10.0.0.1', forged('a'));
      await request('10.0.0.1', forged('b'));
      await expect(request('10.0.0.1', forged('c'))).rejects.toThrow(ThrottlerException);
    });
  });

  describe('signing in', () => {
    it('limits the tries per account, however the username is written', async () => {
      await signIn('10.0.0.1', 'youssef');
      await signIn('10.0.0.1', ' YOUSSEF ');
      await expect(signIn('10.0.0.1', 'youssef')).rejects.toThrow(ThrottlerException);
      await expect(signIn('10.0.0.1', 'mona')).resolves.toBe(true);
    });

    it('limits all accounts together per address', async () => {
      for (const username of ['a', 'b', 'c', 'd', 'e']) await signIn('10.0.0.1', username);
      await expect(signIn('10.0.0.1', 'f')).rejects.toThrow(ThrottlerException);
      await expect(signIn('10.0.0.2', 'f')).resolves.toBe(true);
    });

    it('counts by address without a usable username', async () => {
      await signIn('10.0.0.1');
      await signIn('10.0.0.1', { $ne: null });
      await expect(signIn('10.0.0.1')).rejects.toThrow(ThrottlerException);
    });
  });

  it('counts renewals per session, so a whole school can renew at once', async () => {
    const renew = (refreshToken: string) =>
      guard.canActivate(context('http', refresh, [{ ip: '10.0.0.1', headers: {}, body: { refreshToken } }, {}]));
    for (let i = 0; i < 20; i++) await renew(`token-${i}`);
    await renew('token-0');
    await expect(renew('token-0')).rejects.toThrow(ThrottlerException);
  });

  describe('socket messages', () => {
    it.each([null, undefined, {}, 'text'])('accepts the payload %j', async (payload) => {
      await expect(message('10.0.0.1', payload)).resolves.toBe(true);
    });

    it('counts per user', async () => {
      await message('10.0.0.1', null, tokenOf('a'));
      await message('10.0.0.1', null, tokenOf('a'));
      await expect(message('10.0.0.1', null, tokenOf('a'))).rejects.toThrow(ThrottlerException);
      await expect(message('10.0.0.1', null, tokenOf('b'))).resolves.toBe(true);
    });
  });

  it('writes the limit headers for HTTP', async () => {
    const header = vi.fn();
    await guard.canActivate(context('http', privateRoute, [{ ip: '10.0.0.1', headers: {} }, { header }]));
    expect(header).toHaveBeenCalledWith('X-RateLimit-Limit', 2);
  });
});
