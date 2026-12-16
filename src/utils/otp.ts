/** Shared rules for passwordless email codes. Safe to import from tests and Pages Functions. */

export const CODE_TTL_MS = 10 * 60 * 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_CODES_PER_EMAIL_HOUR = 5;
export const MAX_CODES_PER_IP_HOUR = 8;
export const MAX_CODE_ATTEMPTS = 5;

export function generateNumericCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(bytes[0] % 1_000_000).padStart(6, '0');
}

export async function hashSecret(pepper: string, ...parts: string[]): Promise<string> {
  const data = new TextEncoder().encode([pepper, ...parts].join('\n'));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function isRateLimited(recentCount: number, limit: number): boolean {
  return recentCount >= limit;
}

export function codeStillValid(input: {
  expiresAt: number;
  now: number;
  attempts: number;
}): boolean {
  return input.expiresAt > input.now && input.attempts < MAX_CODE_ATTEMPTS;
}
