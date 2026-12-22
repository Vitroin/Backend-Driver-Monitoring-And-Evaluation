import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigNames } from '@config';
import { CacheService } from '@infrastructure/cache/cache.service';
import { OtpPurpose } from './otp-purpose.enum';
import { OTP_MAX_ATTEMPTS, OTP_RESEND_COOLDOWN_SECONDS, OtpCooldownException, OtpService } from './otp.service';

/** An in-memory stand-in for CacheService, so issue/verify round-trip for real. */
const createCache = () => {
  const store = new Map<string, unknown>();
  return {
    store,
    get: vi.fn(async (key: string) => store.get(key)),
    set: vi.fn(async ({ key, value }: { key: string; value: unknown; ttl?: number }) => void store.set(key, value)),
    delete: vi.fn(async (key: string) => store.delete(key)),
    take: vi.fn(async (key: string) => {
      const value = store.get(key);
      return store.delete(key) ? value : undefined;
    }),
  };
};

describe('OtpService', () => {
  const purpose = OtpPurpose.RESET_PASSWORD;
  const userId = 'user-1';
  const key = `otp:${purpose}:${userId}`;
  let service: OtpService;
  let cache: ReturnType<typeof createCache>;
  const config = {
    getOrThrow: vi.fn(
      (name: string) => ({ [ConfigNames.OTP_SECRET]: 'x'.repeat(32), [ConfigNames.OTP_EXPIRY_MINUTES]: 5 })[name],
    ),
  };
  const wrongFor = (otp: string) => (otp === '000000' ? '111111' : '000000');

  beforeEach(async () => {
    vi.clearAllMocks();
    cache = createCache();
    const moduleRef = await Test.createTestingModule({
      providers: [OtpService, { provide: CacheService, useValue: cache }, { provide: ConfigService, useValue: config }],
    }).compile();
    service = moduleRef.get(OtpService);
  });

  describe('generate', () => {
    it('returns a zero-padded numeric code of the requested length', () => {
      expect(service.generate()).toMatch(/^\d{6}$/);
      expect(service.generate(8)).toMatch(/^\d{8}$/);
    });
  });

  describe('issue', () => {
    it('stores an HMAC of the OTP (never the OTP itself) with the configured lifetime', async () => {
      const otp = await service.issue(purpose, userId);

      const [{ key: storedKey, value, ttl }] = cache.set.mock.calls[0] as unknown as [{ key: string; value: unknown; ttl: number }];
      expect(storedKey).toBe(key);
      expect(ttl).toBe(300);
      expect(JSON.stringify(value)).not.toContain(otp);
      expect(value).toMatchObject({ attempts: 0, hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    });

    it('replaces the previous OTP for the same purpose and user once the cooldown is over', async () => {
      const first = await service.issue(purpose, userId);
      cache.store.delete(`otp-cooldown:${purpose}:${userId}`); // the cooldown key's TTL has run out
      const second = await service.issue(purpose, userId);
      if (first !== second) await expect(service.verify(purpose, userId, first)).resolves.toBe(false);
      await expect(service.verify(purpose, userId, second)).resolves.toBe(true);
    });

    describe('resend cooldown', () => {
      afterEach(() => vi.useRealTimers());

      it('rejects a second request within the cooldown with 429, and keeps the first OTP valid', async () => {
        const otp = await service.issue(purpose, userId);
        const error = await service.issue(purpose, userId).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(OtpCooldownException);
        expect((error as OtpCooldownException).getStatus()).toBe(429);
        expect((error as OtpCooldownException).retryAfterSeconds).toBe(OTP_RESEND_COOLDOWN_SECONDS);
        await expect(service.verify(purpose, userId, otp)).resolves.toBe(true);
      });

      it('stores the cooldown with its own lifetime and reports the seconds left', async () => {
        vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') });
        await service.issue(purpose, userId);
        expect(cache.set).toHaveBeenCalledWith(expect.objectContaining({ key: `otp-cooldown:${purpose}:${userId}`, ttl: OTP_RESEND_COOLDOWN_SECONDS }));

        vi.setSystemTime(new Date('2026-12-22T10:00:45Z'));
        await expect(service.issue(purpose, userId)).rejects.toMatchObject({ retryAfterSeconds: 15 });
      });

      it('allows a new OTP once the cooldown has passed, even if the key has not expired yet', async () => {
        vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') });
        await service.issue(purpose, userId);
        vi.setSystemTime(new Date('2026-12-22T10:01:00Z'));
        await expect(service.issue(purpose, userId)).resolves.toMatch(/^\d{6}$/);
      });

      it('survives the OTP being deleted after too many wrong guesses', async () => {
        const otp = await service.issue(purpose, userId);
        for (let attempt = 0; attempt < OTP_MAX_ATTEMPTS; attempt++) await service.verify(purpose, userId, wrongFor(otp));
        expect(cache.store.has(key)).toBe(false);
        await expect(service.issue(purpose, userId)).rejects.toBeInstanceOf(OtpCooldownException);
      });

      it('applies per purpose and per user', async () => {
        await service.issue(purpose, userId);
        await expect(service.issue(OtpPurpose.SUPER_ADMIN_CHANGE_PASSWORD, userId)).resolves.toMatch(/^\d{6}$/);
        await expect(service.issue(purpose, 'user-2')).resolves.toMatch(/^\d{6}$/);
      });
    });
  });

  describe('verify', () => {
    it('accepts the right OTP once', async () => {
      const otp = await service.issue(purpose, userId);
      await expect(service.verify(purpose, userId, otp)).resolves.toBe(true);
      await expect(service.verify(purpose, userId, otp)).resolves.toBe(false);
    });

    it('with consume: false, checks the OTP and leaves it usable', async () => {
      const otp = await service.issue(purpose, userId);
      await expect(service.verify(purpose, userId, otp, { consume: false })).resolves.toBe(true);
      await expect(service.verify(purpose, userId, otp, { consume: false })).resolves.toBe(true);
      expect(cache.take).not.toHaveBeenCalled();
      // the step that uses it still consumes it
      await expect(service.verify(purpose, userId, otp)).resolves.toBe(true);
      await expect(service.verify(purpose, userId, otp)).resolves.toBe(false);
    });

    it('rejects a wrong OTP and counts the attempt', async () => {
      const otp = await service.issue(purpose, userId);
      await expect(service.verify(purpose, userId, wrongFor(otp))).resolves.toBe(false);
      expect(cache.store.get(key)).toMatchObject({ attempts: 1 });
      await expect(service.verify(purpose, userId, otp)).resolves.toBe(true);
    });

    it('counts wrong guesses with consume: false too, so checking cannot be used to brute-force', async () => {
      const otp = await service.issue(purpose, userId);
      for (let attempt = 0; attempt < OTP_MAX_ATTEMPTS; attempt++) {
        await service.verify(purpose, userId, wrongFor(otp), { consume: false });
      }
      expect(cache.store.has(key)).toBe(false);
      await expect(service.verify(purpose, userId, otp)).resolves.toBe(false);
    });

    it(`deletes the OTP after ${OTP_MAX_ATTEMPTS} wrong guesses`, async () => {
      const otp = await service.issue(purpose, userId);
      for (let attempt = 0; attempt < OTP_MAX_ATTEMPTS; attempt++) await service.verify(purpose, userId, wrongFor(otp));

      expect(cache.store.has(key)).toBe(false);
      await expect(service.verify(purpose, userId, otp)).resolves.toBe(false);
    });

    it('keeps OTPs of different purposes apart', async () => {
      const otp = await service.issue(purpose, userId);
      await expect(service.verify(OtpPurpose.SUPER_ADMIN_CHANGE_PASSWORD, userId, otp)).resolves.toBe(false);
    });

    it('returns false when no OTP was issued', async () => {
      await expect(service.verify(purpose, 'missing', '123456')).resolves.toBe(false);
    });
  });
});
