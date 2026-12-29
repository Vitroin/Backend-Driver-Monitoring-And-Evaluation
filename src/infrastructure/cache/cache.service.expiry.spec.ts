import { createCache } from 'cache-manager';
import { CacheService } from './cache.service';

describe('CacheService.expiresAt', () => {
  const cache = new CacheService(createCache()); // a real store, in memory

  it('tells when a key expires', async () => {
    await cache.set({ key: 'invitation', value: 'user', ttl: 60 });
    const left = (await cache.expiresAt('invitation'))!.getTime() - Date.now();
    expect(left).toBeGreaterThan(58_000);
    expect(left).toBeLessThanOrEqual(60_000);
  });

  it('is undefined for an unknown key', async () => {
    await expect(cache.expiresAt('unknown')).resolves.toBeUndefined();
  });
});
