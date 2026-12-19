import { hashSecret } from '../../../src/utils/otp';
import {
  checkPassword,
  passwordColumnsReady,
  savePassword,
} from '../../_lib/accounts';
import { json, readCookie, type AccountEnv } from '../../_lib/http';

interface SessionUser {
  id: string;
  password_hash: string | null;
  expires_at: number;
}

async function signedInUser(request: Request, env: AccountEnv): Promise<SessionUser | null> {
  if (!env.DB || !env.AUTH_CODE_PEPPER) return null;
  const token = readCookie(request, 'ziminvoice_session');
  if (!token) return null;
  const tokenHash = await hashSecret(env.AUTH_CODE_PEPPER, token);
  return env.DB.prepare(
    `SELECT users.id, users.password_hash, sessions.expires_at
     FROM sessions JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ?`
  )
    .bind(tokenHash)
    .first<SessionUser>();
}

export async function onRequestPost(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_CODE_PEPPER) {
    return json({ error: 'Password changes are not configured on this host yet.' }, 503);
  }
  if (!(await passwordColumnsReady(env.DB))) {
    return json({ error: 'Password accounts need a database update on this host.' }, 503);
  }

  const user = await signedInUser(request, env);
  if (!user || user.expires_at < Date.now()) return json({ error: 'Sign in required.' }, 401);

  let body: { currentPassword?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Enter a new password.' }, 400);
  }

  const password = String(body.password || '');
  if (user.password_hash) {
    const current = String(body.currentPassword || '');
    if (!(await checkPassword(current, user.password_hash))) {
      return json({ error: 'Current password is incorrect.' }, 401);
    }
  }

  const saveError = await savePassword(env.DB, user.id, password, Date.now());
  if (saveError) return json({ error: saveError }, 400);
  return json({ ok: true });
}
