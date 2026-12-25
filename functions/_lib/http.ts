export interface D1Result<T> {
  results?: T[];
}

export interface D1Prepared {
  bind(...values: unknown[]): D1Prepared;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(sql: string): D1Prepared;
}

export interface AccountEnv {
  DB: D1Database;
  AUTH_CODE_PEPPER?: string;
  EMAIL_PROVIDER?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_API_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

export function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('x-forwarded-for') || '';
}

export function readCookie(request: Request, name: string): string {
  const header = request.headers.get('Cookie') || '';
  const parts = header.split(';');
  for (const part of parts) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return '';
}

function cookieFlags(request: Request | undefined, path: string): string {
  const secure = !request || new URL(request.url).protocol === 'https:' ? 'Secure; ' : '';
  return `HttpOnly; ${secure}SameSite=Lax; Path=${path}`;
}

export function sessionCookie(token: string, maxAge: number, request?: Request): string {
  return `ziminvoice_session=${encodeURIComponent(token)}; ${cookieFlags(request, '/')}; Max-Age=${maxAge}`;
}

export function clearSessionCookie(request?: Request): string {
  return `ziminvoice_session=; ${cookieFlags(request, '/')}; Max-Age=0`;
}

/** Short-lived PKCE cookie. Path covers /api/auth/google/start and /callback. */
export function googleOauthCookie(payload: string, maxAge = 600, request?: Request): string {
  return `ziminvoice_google_oauth=${encodeURIComponent(payload)}; ${cookieFlags(request, '/api/auth/google')}; Max-Age=${maxAge}`;
}

export function clearGoogleOauthCookie(request?: Request): string {
  return `ziminvoice_google_oauth=; ${cookieFlags(request, '/api/auth/google')}; Max-Age=0`;
}

/** SameSite=Lax cookies already block most cross-site POSTs. Reject a mismatched Origin when the browser sent one. */
export function mutationOriginAllowed(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
