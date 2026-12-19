import { hashSecret } from '../../../src/utils/otp';
import { missingPasswordColumn, passwordColumnsReady } from '../../_lib/accounts';
import { authProviders } from '../../_lib/google';
import { json, readCookie, type AccountEnv } from '../../_lib/http';

interface SessionUser {
  id: string;
  email: string;
  display_name: string;
  expires_at: number;
  password_hash?: string | null;
}

export async function onRequestGet(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  const google = authProviders(env).google;
  if (!env.DB || !env.AUTH_CODE_PEPPER) {
    return json({ user: null, providers: { email: true, google, password: false } });
  }
  const password = await passwordColumnsReady(env.DB);
  const providers = { email: true, google, password };
  const token = readCookie(request, 'ziminvoice_session');
  if (!token) return json({ user: null, providers });
  const tokenHash = await hashSecret(env.AUTH_CODE_PEPPER, token);
  let row: SessionUser | null = null;
  try {
    row = await env.DB.prepare(
      `SELECT users.id, users.email, users.display_name, users.password_hash, sessions.expires_at
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ?`
    )
      .bind(tokenHash)
      .first<SessionUser>();
  } catch (error) {
    if (!missingPasswordColumn(error)) throw error;
    row = await env.DB.prepare(
      `SELECT users.id, users.email, users.display_name, sessions.expires_at
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ?`
    )
      .bind(tokenHash)
      .first<SessionUser>();
  }
  if (!row || row.expires_at < Date.now()) return json({ user: null, providers });
  return json({
    user: {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      hasPassword: Boolean(row.password_hash),
    },
    providers,
  });
}
