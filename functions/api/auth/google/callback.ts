import { hashSecret, SESSION_TTL_MS } from '../../../../src/utils/otp';
import {
  acceptedGoogleProfile,
  decodeOauthPayload,
  googleCallbackUrl,
  googleConfigured,
  linkGoogleAccount,
  redirectTo,
  timingSafeEqual,
} from '../../../_lib/google';
import { clearGoogleOauthCookie, readCookie, sessionCookie, type AccountEnv } from '../../../_lib/http';

const OAUTH_COOKIE = 'ziminvoice_google_oauth';

async function googleProfile(accessToken: string): Promise<unknown | null> {
  try {
    const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function exchangeCode(input: {
  clientId: string;
  clientSecret: string;
  code: string;
  verifier: string;
  redirectUri: string;
}): Promise<string | null> {
  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        client_id: input.clientId,
        client_secret: input.clientSecret,
        code: input.code,
        code_verifier: input.verifier,
        grant_type: 'authorization_code',
        redirect_uri: input.redirectUri,
      }),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { access_token?: unknown };
    return typeof payload.access_token === 'string' && payload.access_token ? payload.access_token : null;
  } catch {
    return null;
  }
}

export async function onRequestGet(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const fail = (code: string) =>
    redirectTo(`${url.origin}/?auth_error=${code}`, [clearGoogleOauthCookie(request)]);

  const oauthError = url.searchParams.get('error');
  if (oauthError) {
    return fail(oauthError === 'access_denied' ? 'google_cancelled' : 'google_failed');
  }
  if (!googleConfigured(env)) return fail('google_not_configured');
  if (!env.DB || !env.AUTH_CODE_PEPPER) return fail('google_failed');

  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const saved = decodeOauthPayload(readCookie(request, OAUTH_COOKIE));
  const stateOk = timingSafeEqual(state, saved?.state ?? '');
  if (!saved || !code || !stateOk) return fail('google_failed');

  const accessToken = await exchangeCode({
    clientId: env.GOOGLE_CLIENT_ID!.trim(),
    clientSecret: env.GOOGLE_CLIENT_SECRET!.trim(),
    code,
    verifier: saved.verifier,
    redirectUri: googleCallbackUrl(url.origin),
  });
  if (!accessToken) return fail('google_failed');

  const profileResult = acceptedGoogleProfile(await googleProfile(accessToken));
  if ('reason' in profileResult) {
    return fail(profileResult.reason === 'unverified' ? 'google_unverified' : 'google_failed');
  }

  const now = Date.now();
  let user: { id: string };
  try {
    user = await linkGoogleAccount(env.DB, profileResult.profile, now);
  } catch (error) {
    console.error(error);
    return fail('google_failed');
  }

  const token = crypto.randomUUID() + crypto.randomUUID();
  const tokenHash = await hashSecret(env.AUTH_CODE_PEPPER, token);
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(crypto.randomUUID(), user.id, tokenHash, now + SESSION_TTL_MS, now)
    .run();

  return redirectTo(`${url.origin}/`, [
    clearGoogleOauthCookie(request),
    sessionCookie(token, Math.floor(SESSION_TTL_MS / 1000), request),
  ]);
}
