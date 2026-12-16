import { describe, expect, it } from 'vitest';
import { codeStillValid, generateNumericCode, hashSecret, isRateLimited, MAX_CODE_ATTEMPTS } from './otp';

describe('email code rules', () => {
  it('issues a 6 digit code and hashes it with the pepper', async () => {
    const code = generateNumericCode();
    expect(code).toMatch(/^\d{6}$/);
    const hash = await hashSecret('pepper', 'ada@example.com', code);
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain(code);
    expect(await hashSecret('pepper', 'ada@example.com', code)).toBe(hash);
    expect(await hashSecret('other', 'ada@example.com', code)).not.toBe(hash);
  });

  it('rate limits and expires codes', () => {
    expect(isRateLimited(4, 5)).toBe(false);
    expect(isRateLimited(5, 5)).toBe(true);
    const now = 1_000_000;
    expect(codeStillValid({ expiresAt: now + 1, now, attempts: 0 })).toBe(true);
    expect(codeStillValid({ expiresAt: now, now, attempts: 0 })).toBe(false);
    expect(codeStillValid({ expiresAt: now + 1, now, attempts: MAX_CODE_ATTEMPTS })).toBe(false);
  });
});
