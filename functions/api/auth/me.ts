import { hashSecret } from '../../../src/utils/otp';
import { authProviders } from '../../_lib/google';
import { json, readCookie, type AccountEnv } from '../../_lib/http';

interface SessionUser {
  id: string;
  email: string;
  display_name: string;
  expires_at: number;
}

export async function onRequestGet(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  const providers = authProviders(env);
  if (!env.DB || !env.AUTH_CODE_PEPPER) return json({ user: null, providers });
  const token = readCookie(request, 'ziminvoice_session');
  if (!token) return json({ user: null, providers });
  const tokenHash = await hashSecret(env.AUTH_CODE_PEPPER, token);
  const row = await env.DB.prepare(
    `SELECT users.id, users.email, users.display_name, sessions.expires_at
     FROM sessions JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ?`
  )
    .bind(tokenHash)
    .first<SessionUser>();
  if (!row || row.expires_at < Date.now()) return json({ user: null, providers });
  return json({
    user: { id: row.id, email: row.email, displayName: row.display_name },
    providers,
  });
}
