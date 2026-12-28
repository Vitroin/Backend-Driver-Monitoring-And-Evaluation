import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerStorageService } from '@nestjs/throttler';
import { AppThrottlerGuard } from './app-throttler.guard';

describe('AppThrottlerGuard', () => {
  let guard: AppThrottlerGuard;
  let storage: ThrottlerStorageService;
  class Target {}
  const handler = () => undefined;

  const context = (type: string, args: unknown[]) =>
    ({
      getType: () => type,
      getClass: () => Target,
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => args[0], getResponse: () => args[1] }),
      switchToWs: () => ({ getClient: () => args[0], getData: () => args[1] }),
    }) as unknown as ExecutionContext;
  const message = (address: string, payload: unknown) =>
    context('ws', [{ handshake: { address, headers: {} } }, payload]);

  beforeEach(async () => {
    storage = new ThrottlerStorageService();
    guard = new AppThrottlerGuard([{ ttl: 60_000, limit: 2 }], storage, new Reflector());
    await guard.onModuleInit();
  });
  afterEach(() => storage.onApplicationShutdown());

  it.each([null, undefined, {}, 'text'])('accepts a socket message with the payload %j', async (payload) => {
    await expect(guard.canActivate(message('10.0.0.1', payload))).resolves.toBe(true);
  });

  it('limits socket messages per address', async () => {
    await guard.canActivate(message('10.0.0.1', null));
    await guard.canActivate(message('10.0.0.1', null));
    await expect(guard.canActivate(message('10.0.0.1', null))).rejects.toThrow(ThrottlerException);
    await expect(guard.canActivate(message('10.0.0.2', null))).resolves.toBe(true);
  });

  it('still writes the limit headers for HTTP', async () => {
    const header = vi.fn();
    await guard.canActivate(context('http', [{ ip: '10.0.0.1', headers: {} }, { header }]));
    expect(header).toHaveBeenCalledWith('X-RateLimit-Limit', 2);
  });
});
