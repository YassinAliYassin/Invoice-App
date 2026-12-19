import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as startGet } from './start';
import { onRequestGet as callbackGet } from './callback';
import { onRequestGet as meGet } from '../me';
import { codeChallengeS256, timingSafeEqual } from '../../../_lib/google';
import type { AccountEnv, D1Database, D1Prepared } from '../../../_lib/http';

interface UserRecord {
  id: string;
  email: string;
  display_name: string;
  created_at: number;
}

interface OauthRecord {
  provider: string;
  provider_user_id: string;
  user_id: string;
  email: string;
  created_at: number;
}

interface SessionRecord {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: number;
  created_at: number;
}

class MemoryD1 implements D1Database {
  users: UserRecord[] = [];
  oauthIdentities: OauthRecord[] = [];
  sessions: SessionRecord[] = [];
  hasOauthTable = true;

  prepare(sql: string): D1Prepared {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    const bind = (...values: unknown[]): D1Prepared => {
      const execFirst = async <T>(): Promise<T | null> => {
        if (normalized.startsWith('SELECT password_hash FROM users')) {
          return null;
        }
        if (normalized.startsWith('SELECT user_id FROM oauth_identities')) {
          if (!this.hasOauthTable) throw new Error('D1_ERROR: no such table: oauth_identities');
          const [provider, sub] = values as [string, string];
          const found = this.oauthIdentities.find(
            (r) => r.provider === provider && r.provider_user_id === sub
          );
          return (found ? { user_id: found.user_id } : null) as T | null;
        }
        if (normalized.startsWith('SELECT id, email, display_name FROM users WHERE id = ?')) {
          const [id] = values as [string];
          const found = this.users.find((u) => u.id === id);
          return (found
            ? { id: found.id, email: found.email, display_name: found.display_name }
            : null) as T | null;
        }
        if (normalized.startsWith('SELECT id, email, display_name FROM users WHERE email = ?')) {
          const [email] = values as [string];
          const found = this.users.find((u) => u.email === email);
          return (found
            ? { id: found.id, email: found.email, display_name: found.display_name }
            : null) as T | null;
        }
        if (normalized.includes('FROM sessions JOIN users ON users.id = sessions.user_id')) {
          const [tokenHash] = values as [string];
          const sess = this.sessions.find((s) => s.token_hash === tokenHash);
          if (!sess) return null;
          const user = this.users.find((u) => u.id === sess.user_id);
          if (!user) return null;
          return {
            id: user.id,
            email: user.email,
            display_name: user.display_name,
            expires_at: sess.expires_at,
          } as T;
        }
        throw new Error(`Unhandled first SQL: ${normalized}`);
      };

      const execRun = async (): Promise<unknown> => {
        if (normalized.startsWith('INSERT INTO users')) {
          const [id, email, display_name, created_at] = values as [string, string, string, number];
          if (this.users.some((u) => u.email === email)) {
            throw new Error('UNIQUE constraint failed: users.email');
          }
          this.users.push({ id, email, display_name, created_at });
          return { success: true };
        }
        if (normalized.startsWith('INSERT INTO oauth_identities')) {
          if (!this.hasOauthTable) throw new Error('D1_ERROR: no such table: oauth_identities');
          const [provider, provider_user_id, user_id, email, created_at] = values as [
            string,
            string,
            string,
            string,
            number,
          ];
          const existing = this.oauthIdentities.find(
            (r) => r.provider === provider && r.provider_user_id === provider_user_id
          );
          if (existing) {
            existing.user_id = user_id;
            existing.email = email;
          } else {
            this.oauthIdentities.push({ provider, provider_user_id, user_id, email, created_at });
          }
          return { success: true };
        }
        if (normalized.startsWith('INSERT INTO sessions')) {
          const [id, user_id, token_hash, expires_at, created_at] = values as [
            string,
            string,
            string,
            number,
            number,
          ];
          this.sessions.push({ id, user_id, token_hash, expires_at, created_at });
          return { success: true };
        }
        throw new Error(`Unhandled run SQL: ${normalized}`);
      };

      return {
        bind,
        first: execFirst,
        all: async <T>() => ({ results: [] as T[] }),
        run: execRun,
      };
    };

    return bind();
  }
}

function getSetCookies(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const single = response.headers.get('Set-Cookie');
  return single ? [single] : [];
}

function extractCookiePair(setCookie: string): string {
  return setCookie.split(';')[0];
}

function makeEnv(db: MemoryD1, overrides: Partial<AccountEnv> = {}): AccountEnv {
  return {
    DB: db,
    AUTH_CODE_PEPPER: 'test-pepper-secret',
    GOOGLE_CLIENT_ID: 'test-google-client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    ...overrides,
  };
}

describe('Google OAuth PKCE & timing-safe helpers', () => {
  it('matches RFC 7636 appendix B S256 test vector', async () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(await codeChallengeS256(verifier)).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('compares strings in constant time', () => {
    expect(timingSafeEqual('abc123', 'abc123')).toBe(true);
    expect(timingSafeEqual('abc123', 'abc124')).toBe(false);
    expect(timingSafeEqual('short', 'longer-value')).toBe(false);
    expect(timingSafeEqual('', '')).toBe(true);
  });
});

describe('GET /api/auth/google/start', () => {
  it('redirects cleanly to /?auth_error=google_not_configured when env vars are missing', async () => {
    const db = new MemoryD1();
    const env = makeEnv(db, { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' });
    const response = await startGet({
      request: new Request('https://ziminvoice.com/api/auth/google/start'),
      env,
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      'https://ziminvoice.com/?auth_error=google_not_configured'
    );
    expect(getSetCookies(response)).toHaveLength(0);
  });

  it('sets a short-lived HttpOnly PKCE cookie and redirects to Google OAuth', async () => {
    const db = new MemoryD1();
    const env = makeEnv(db);
    const response = await startGet({
      request: new Request('https://ziminvoice.com/api/auth/google/start'),
      env,
    });
    expect(response.status).toBe(302);
    const location = response.headers.get('Location') || '';
    const googleUrl = new URL(location);
    expect(googleUrl.origin + googleUrl.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth'
    );
    expect(googleUrl.searchParams.get('client_id')).toBe(env.GOOGLE_CLIENT_ID);
    expect(googleUrl.searchParams.get('redirect_uri')).toBe(
      'https://ziminvoice.com/api/auth/google/callback'
    );
    expect(googleUrl.searchParams.get('response_type')).toBe('code');
    expect(googleUrl.searchParams.get('scope')).toBe('openid email profile');
    expect(googleUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(googleUrl.searchParams.get('prompt')).toBe('select_account');

    const cookies = getSetCookies(response);
    expect(cookies).toHaveLength(1);
    const cookie = cookies[0];
    expect(cookie).toContain('ziminvoice_google_oauth=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/api/auth/google');
    expect(cookie).toContain('Max-Age=600');

    const rawValue = decodeURIComponent(extractCookiePair(cookie).split('=')[1]);
    const parsed = JSON.parse(rawValue) as { state: string; verifier: string };
    expect(googleUrl.searchParams.get('state')).toBe(parsed.state);
    expect(googleUrl.searchParams.get('code_challenge')).toBe(
      await codeChallengeS256(parsed.verifier)
    );
  });
});

describe('GET /api/auth/google/callback and GET /api/auth/me', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  async function beginFlow(env: AccountEnv) {
    const startRes = await startGet({
      request: new Request('https://ziminvoice.com/api/auth/google/start'),
      env,
    });
    const googleUrl = new URL(startRes.headers.get('Location')!);
    const state = googleUrl.searchParams.get('state')!;
    const cookiePair = extractCookiePair(getSetCookies(startRes)[0]);
    const parsed = JSON.parse(decodeURIComponent(cookiePair.split('=')[1])) as {
      state: string;
      verifier: string;
    };
    return { state, verifier: parsed.verifier, cookieHeader: cookiePair };
  }

  function mockGoogleFetch(options: {
    tokenStatus?: number;
    tokenBody?: unknown;
    userinfoStatus?: number;
    userinfoBody?: unknown;
    onTokenRequest?: (params: URLSearchParams) => void;
  }) {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://oauth2.googleapis.com/token') {
        if (options.onTokenRequest && init?.body instanceof URLSearchParams) {
          options.onTokenRequest(init.body);
        }
        return new Response(
          JSON.stringify(options.tokenBody ?? { access_token: 'google-access-token' }),
          {
            status: options.tokenStatus ?? 200,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }
      if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return new Response(JSON.stringify(options.userinfoBody ?? {}), {
          status: options.userinfoStatus ?? 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    }) as typeof fetch;
  }

  it('handles ?error=access_denied by clearing the cookie and redirecting with google_cancelled', async () => {
    const db = new MemoryD1();
    const env = makeEnv(db);
    const { cookieHeader } = await beginFlow(env);

    const response = await callbackGet({
      request: new Request(
        'https://ziminvoice.com/api/auth/google/callback?error=access_denied',
        { headers: { Cookie: cookieHeader } }
      ),
      env,
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      'https://ziminvoice.com/?auth_error=google_cancelled'
    );
    expect(getSetCookies(response)[0]).toContain('ziminvoice_google_oauth=;');
    expect(getSetCookies(response)[0]).toContain('Max-Age=0');
  });

  it('handles other OAuth errors by clearing the cookie and redirecting with google_failed', async () => {
    const db = new MemoryD1();
    const env = makeEnv(db);
    const response = await callbackGet({
      request: new Request('https://ziminvoice.com/api/auth/google/callback?error=server_error'),
      env,
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      'https://ziminvoice.com/?auth_error=google_failed'
    );
    expect(getSetCookies(response)[0]).toContain('Max-Age=0');
  });

  it('rejects state mismatch and clears the OAuth cookie', async () => {
    const db = new MemoryD1();
    const env = makeEnv(db);
    const { cookieHeader } = await beginFlow(env);

    const response = await callbackGet({
      request: new Request(
        'https://ziminvoice.com/api/auth/google/callback?code=abc&state=wrong-state',
        { headers: { Cookie: cookieHeader } }
      ),
      env,
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      'https://ziminvoice.com/?auth_error=google_failed'
    );
    expect(getSetCookies(response)[0]).toContain('Max-Age=0');
    expect(db.users).toHaveLength(0);
    expect(db.sessions).toHaveLength(0);
  });

  it('rejects unverified Google emails (boolean false or non-boolean true)', async () => {
    const db = new MemoryD1();
    const env = makeEnv(db);

    for (const emailVerified of [false, 'true', undefined]) {
      const { state, cookieHeader } = await beginFlow(env);
      mockGoogleFetch({
        userinfoBody: {
          sub: 'google-sub-1',
          email: 'unverified@example.com',
          email_verified: emailVerified,
          name: 'Unverified User',
        },
      });

      const response = await callbackGet({
        request: new Request(
          `https://ziminvoice.com/api/auth/google/callback?code=ok-code&state=${encodeURIComponent(state)}`,
          { headers: { Cookie: cookieHeader } }
        ),
        env,
      });
      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(
        'https://ziminvoice.com/?auth_error=google_unverified'
      );
      expect(db.users).toHaveLength(0);
      expect(db.sessions).toHaveLength(0);
    }
  });

  it('creates a new user, oauth_identity, and session on first Google sign-up, and /api/auth/me recognizes the session', async () => {
    const db = new MemoryD1();
    const env = makeEnv(db);
    const { state, verifier, cookieHeader } = await beginFlow(env);

    let capturedParams: URLSearchParams | null = null;
    mockGoogleFetch({
      onTokenRequest: (params) => {
        capturedParams = params;
      },
      userinfoBody: {
        sub: 'google-sub-new-1',
        email: 'NewOwner@HarareCo.co.zw',
        email_verified: true,
        name: 'Tendai Moyo',
      },
    });

    const response = await callbackGet({
      request: new Request(
        `https://ziminvoice.com/api/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: cookieHeader } }
      ),
      env,
    });

    expect(capturedParams?.get('code_verifier')).toBe(verifier);
    expect(capturedParams?.get('redirect_uri')).toBe(
      'https://ziminvoice.com/api/auth/google/callback'
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://ziminvoice.com/');

    const cookies = getSetCookies(response);
    expect(cookies.some((c) => c.startsWith('ziminvoice_google_oauth=;') && c.includes('Max-Age=0'))).toBe(true);
    const sessionSetCookie = cookies.find((c) => c.startsWith('ziminvoice_session='));
    expect(sessionSetCookie).toBeDefined();
    expect(sessionSetCookie).toContain('HttpOnly');
    expect(sessionSetCookie).toContain('Secure');
    expect(sessionSetCookie).toContain('SameSite=Lax');
    expect(sessionSetCookie).toContain('Path=/');

    expect(db.users).toHaveLength(1);
    expect(db.users[0].email).toBe('newowner@harareco.co.zw');
    expect(db.users[0].display_name).toBe('Tendai Moyo');
    expect(db.oauthIdentities).toHaveLength(1);
    expect(db.oauthIdentities[0].user_id).toBe(db.users[0].id);
    expect(db.sessions).toHaveLength(1);

    const meRes = await meGet({
      request: new Request('https://ziminvoice.com/api/auth/me', {
        headers: { Cookie: extractCookiePair(sessionSetCookie!) },
      }),
      env,
    });
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as {
      user: { id: string; email: string; displayName: string } | null;
      providers: { email: boolean; google: boolean };
    };
    expect(meBody.user).toEqual({
      id: db.users[0].id,
      email: 'newowner@harareco.co.zw',
      displayName: 'Tendai Moyo',
      hasPassword: false,
    });
    expect(meBody.providers).toEqual({ email: true, google: true, password: true });
  });

  it('links an existing email-code user by verified lowercase email and preserves their user_id', async () => {
    const db = new MemoryD1();
    db.users.push({
      id: 'existing-email-user-id',
      email: 'owner@ziminvoice.com',
      display_name: 'Existing Owner',
      created_at: 1000,
    });
    const env = makeEnv(db);
    const { state, cookieHeader } = await beginFlow(env);

    mockGoogleFetch({
      userinfoBody: {
        sub: 'google-sub-linked-1',
        email: 'Owner@ZimInvoice.com',
        email_verified: true,
        name: 'Owner Google Name',
      },
    });

    const response = await callbackGet({
      request: new Request(
        `https://ziminvoice.com/api/auth/google/callback?code=code-link&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: cookieHeader } }
      ),
      env,
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://ziminvoice.com/');
    expect(db.users).toHaveLength(1);
    expect(db.users[0].id).toBe('existing-email-user-id');
    expect(db.oauthIdentities).toHaveLength(1);
    expect(db.oauthIdentities[0].user_id).toBe('existing-email-user-id');
    expect(db.sessions).toHaveLength(1);
    expect(db.sessions[0].user_id).toBe('existing-email-user-id');
  });

  it('falls back cleanly to users table by email when oauth_identities has not been migrated yet', async () => {
    const db = new MemoryD1();
    db.hasOauthTable = false;
    db.users.push({
      id: 'pre-migration-user',
      email: 'legacy@ziminvoice.com',
      display_name: 'Legacy User',
      created_at: 1000,
    });
    const env = makeEnv(db);
    const { state, cookieHeader } = await beginFlow(env);

    mockGoogleFetch({
      userinfoBody: {
        sub: 'google-sub-legacy',
        email: 'legacy@ziminvoice.com',
        email_verified: true,
        name: 'Legacy User',
      },
    });

    const response = await callbackGet({
      request: new Request(
        `https://ziminvoice.com/api/auth/google/callback?code=code-legacy&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: cookieHeader } }
      ),
      env,
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://ziminvoice.com/');
    expect(db.sessions).toHaveLength(1);
    expect(db.sessions[0].user_id).toBe('pre-migration-user');
  });

  it('reports providers.google = false on /api/auth/me when Google secrets are missing', async () => {
    const db = new MemoryD1();
    const env = makeEnv(db, { GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined });

    const meRes = await meGet({
      request: new Request('https://ziminvoice.com/api/auth/me'),
      env,
    });
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toEqual({
      user: null,
      providers: { email: true, google: false, password: true },
    });
  });
});
