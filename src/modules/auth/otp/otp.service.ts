import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'node:crypto';
import { OtpPurpose } from './otp-purpose.enum';
import { CacheService } from '@infrastructure/cache/cache.service';
import { ConfigNames } from '@config';

interface OtpRecord {
  /** HMAC-SHA256 of the OTP, hex encoded. */
  hash: string;
  /** Wrong guesses so far. */
  attempts: number;
  /** Epoch milliseconds; kept so a wrong guess can rewrite the record without extending its lifetime. */
  expiresAt: number;
}

export const OTP_LENGTH = 6;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

/** 429: a new OTP was asked for too soon after the last one for the same purpose and user. */
export class OtpCooldownException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: `Please wait ${retryAfterSeconds} seconds before requesting a new code`,
        retryAfterSeconds,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

@Injectable()
export class OtpService {
  constructor(
    private readonly cacheService: CacheService,
    private readonly config: ConfigService,
  ) {}

  generate(length: number = OTP_LENGTH): string {
    return crypto
      .randomInt(0, 10 ** length)
      .toString()
      .padStart(length, '0');
  }

  /**
   * Generates an OTP and stores its HMAC, replacing any previous OTP for the same purpose and user.
   * @param {OtpPurpose} purpose  The purpose of the OTP.
   * @param {string} userId The ID of the user for whom the OTP is being generated.
   * @throws OtpCooldownException (429) when an OTP was issued for the same purpose and user less than
   *   `OTP_RESEND_COOLDOWN_SECONDS` ago. The earlier OTP stays valid.
   * @returns The plain OTP, to be sent to the user.
   */
  async issue(purpose: OtpPurpose, userId: string): Promise<string> {
    // The cooldown has its own key: the OTP record is deleted after too many wrong guesses, and that must not
    // also clear the cooldown (otherwise guessing 5 times would unlock an immediate new code)
    const cooldownKey = this.cooldownKey(purpose, userId);
    const lastIssuedAt = await this.cacheService.get<number>(cooldownKey);
    if (lastIssuedAt !== undefined) {
      const waitSeconds = Math.ceil((lastIssuedAt + OTP_RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000);
      if (waitSeconds > 0) throw new OtpCooldownException(waitSeconds);
    }

    const key = this.cacheKey(purpose, userId);
    const otp = this.generate();
    const ttl = this.config.getOrThrow<number>(ConfigNames.OTP_EXPIRY_MINUTES) * 60;
    const record: OtpRecord = { hash: this.hmac(otp), attempts: 0, expiresAt: Date.now() + ttl * 1000 };
    await this.cacheService.set({ key, value: record, ttl });
    await this.cacheService.set({ key: cooldownKey, value: Date.now(), ttl: OTP_RESEND_COOLDOWN_SECONDS });
    return otp;
  }

  /**
   * Checks an OTP. By default a correct OTP is consumed (it works once); with `consume: false` it is only checked
   * and stays usable (a "check the code" step before the step that uses it). Wrong guesses count either way:
   * after `OTP_MAX_ATTEMPTS` of them the OTP is deleted, so a 6-digit code can't be brute-forced within its lifetime.
   * @param {OtpPurpose} purpose The purpose of the OTP.
   * @param {string} userId The ID of the user for whom the OTP is being verified.
   * @param {string} otp The OTP to verify.
   * @param {{ consume?: boolean }} options `consume: false` checks the OTP without using it up.
   * @returns {Promise<boolean>} True if the OTP is valid, false otherwise.
   */
  async verify(purpose: OtpPurpose, userId: string, otp: string, { consume = true } = {}): Promise<boolean> {
    const key = this.cacheKey(purpose, userId);
    const record = await this.cacheService.get<OtpRecord>(key);
    if (!record) return false;

    if (this.matches(record.hash, otp)) {
      if (!consume) return true;
      // take() is atomic: if two requests race with the right OTP, only one of them gets it
      return (await this.cacheService.take<OtpRecord>(key)) !== undefined;
    }

    const attempts = record.attempts + 1;
    const remainingSeconds = Math.ceil((record.expiresAt - Date.now()) / 1000);
    if (attempts >= OTP_MAX_ATTEMPTS || remainingSeconds <= 0) await this.cacheService.delete(key);
    else await this.cacheService.set({ key, value: { ...record, attempts }, ttl: remainingSeconds });
    return false;
  }

  private matches(expectedHash: string, otp: string): boolean {
    const expected = Buffer.from(expectedHash, 'hex');
    const actual = Buffer.from(this.hmac(otp), 'hex');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }

  private hmac(otp: string): string {
    return crypto.createHmac('sha256', this.config.getOrThrow<string>(ConfigNames.OTP_SECRET)).update(otp).digest('hex');
  }

  private cacheKey(purpose: OtpPurpose, userId: string): string {
    return `otp:${purpose}:${userId}`;
  }

  private cooldownKey(purpose: OtpPurpose, userId: string): string {
    return `otp-cooldown:${purpose}:${userId}`;
  }
}
