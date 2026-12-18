import type { AccountEnv, D1Database } from './http';

export const GOOGLE_OAUTH_TTL_SECONDS = 10 * 60;

export interface GoogleOauthPayload {
  state: string;
  verifier: string;
}

export interface GoogleProfile {
  sub: string;
  email: string;
  email_verified: true;
  name?: string;
}

export interface LinkedUser {
  id: string;
  email: string;
  display_name: string;
}

export function googleConfigured(env: Pick<AccountEnv, 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET'>): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());
}

export function authProviders(env: Pick<AccountEnv, 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET'>): {
  email: true;
  google: boolean;
} {
  return { email: true, google: googleConfigured(env) };
}

export function timingSafeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let index = 0; index < length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function randomUrlSafe(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/** S256 PKCE challenge. Verified against the RFC 7636 appendix B vector. */
export async function codeChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}

export function googleCallbackUrl(origin: string): string {
  return `${origin}/api/auth/google/callback`;
}

export function googleAuthUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', input.clientId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', input.state);
  url.searchParams.set('code_challenge', input.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}

export function encodeOauthPayload(payload: GoogleOauthPayload): string {
  return JSON.stringify({ state: payload.state, verifier: payload.verifier });
}

export function decodeOauthPayload(raw: string): GoogleOauthPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GoogleOauthPayload>;
    if (typeof parsed.state !== 'string' || typeof parsed.verifier !== 'string') return null;
    if (!parsed.state || !parsed.verifier) return null;
    return { state: parsed.state, verifier: parsed.verifier };
  } catch {
    return null;
  }
}

export function redirectTo(location: string, cookies: string[] = []): Response {
  const headers = new Headers();
  headers.set('Location', location);
  headers.set('Cache-Control', 'no-store');
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
}

export function isMissingOauthTable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table/i.test(message) && /oauth_identities/i.test(message);
}

export function acceptedGoogleProfile(
  raw: unknown
): { ok: true; profile: GoogleProfile } | { ok: false; reason: 'unverified' | 'invalid' } {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'invalid' };
  const body = raw as Record<string, unknown>;
  const email = String(body.email || '').trim().toLowerCase();
  const sub = String(body.sub || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !sub) {
    return { ok: false, reason: 'invalid' };
  }
  // Strict: Google sometimes stringifies this claim. Only boolean true is accepted.
  if (body.email_verified !== true) return { ok: false, reason: 'unverified' };
  const name = typeof body.name === 'string' ? body.name : undefined;
  return { ok: true, profile: { sub, email, email_verified: true, name } };
}

function displayNameFor(name: string | undefined, email: string): string {
  const fallback = email.split('@')[0] || 'Member';
  const chosen = (name || '').trim() || fallback;
  return chosen.slice(0, 80);
}

/**
 * Link a verified Google account to a ZimInvoice user.
 * An existing email-code user with the same lowercase email is reused.
 * If oauth_identities has not been migrated yet, sign-in still works by email.
 */
export async function linkGoogleAccount(
  db: D1Database,
  profile: GoogleProfile,
  now: number
): Promise<LinkedUser> {
  let tableReady = true;
  let identityUserId = '';
  try {
    const identity = await db
      .prepare('SELECT user_id FROM oauth_identities WHERE provider = ? AND provider_user_id = ?')
      .bind('google', profile.sub)
      .first<{ user_id: string }>();
    identityUserId = identity?.user_id || '';
  } catch (error) {
    if (!isMissingOauthTable(error)) throw error;
    tableReady = false;
  }

  let user: LinkedUser | null = null;
  if (identityUserId) {
    user = await db
      .prepare('SELECT id, email, display_name FROM users WHERE id = ?')
      .bind(identityUserId)
      .first<LinkedUser>();
  }
  if (!user) {
    user = await db
      .prepare('SELECT id, email, display_name FROM users WHERE email = ?')
      .bind(profile.email)
      .first<LinkedUser>();
  }
  if (!user) {
    const id = crypto.randomUUID();
    const displayName = displayNameFor(profile.name, profile.email);
    try {
      await db
        .prepare('INSERT INTO users (id, email, display_name, created_at) VALUES (?, ?, ?, ?)')
        .bind(id, profile.email, displayName, now)
        .run();
      user = { id, email: profile.email, display_name: displayName };
    } catch (error) {
      const existing = await db
        .prepare('SELECT id, email, display_name FROM users WHERE email = ?')
        .bind(profile.email)
        .first<LinkedUser>();
      if (!existing) throw error;
      user = existing;
    }
  }

  if (tableReady) {
    try {
      await db
        .prepare(
          `INSERT INTO oauth_identities (provider, provider_user_id, user_id, email, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(provider, provider_user_id) DO UPDATE SET
             user_id = excluded.user_id,
             email = excluded.email`
        )
        .bind('google', profile.sub, user.id, profile.email, now)
        .run();
    } catch (error) {
      if (!isMissingOauthTable(error)) throw error;
    }
  }

  return user;
}
