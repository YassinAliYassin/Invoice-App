import { hashSecret } from '../../src/utils/otp';
import { json, readCookie, type AccountEnv } from '../_lib/http';

const MAX_BYTES = 1_500_000;

interface SessionUser {
  id: string;
  expires_at: number;
}

async function userId(request: Request, env: AccountEnv): Promise<string | null> {
  if (!env.DB || !env.AUTH_CODE_PEPPER) return null;
  const token = readCookie(request, 'ziminvoice_session');
  if (!token) return null;
  const tokenHash = await hashSecret(env.AUTH_CODE_PEPPER, token);
  const row = await env.DB.prepare('SELECT user_id AS id, expires_at FROM sessions WHERE token_hash = ?')
    .bind(tokenHash)
    .first<SessionUser>();
  if (!row || row.expires_at < Date.now()) return null;
  return row.id;
}

export async function onRequestGet(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const id = await userId(context.request, context.env);
  if (!id) return json({ error: 'Sign in required.' }, 401);
  const row = await context.env.DB.prepare('SELECT payload, updated_at FROM user_data WHERE user_id = ?')
    .bind(id)
    .first<{ payload: string; updated_at: number }>();
  return json({ payload: row?.payload ? JSON.parse(row.payload) : {}, updatedAt: row?.updated_at || 0 });
}

export async function onRequestPut(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const id = await userId(context.request, context.env);
  if (!id) return json({ error: 'Sign in required.' }, 401);
  const text = await context.request.text();
  if (text.length > MAX_BYTES) return json({ error: 'The books are too large to sync.' }, 413);
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return json({ error: 'The sync body was not JSON.' }, 400);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return json({ error: 'The sync body must be an object of books.' }, 400);
  }
  const incoming = payload as Record<string, unknown>;
  const existing = await context.env.DB.prepare('SELECT payload FROM user_data WHERE user_id = ?')
    .bind(id)
    .first<{ payload: string }>();
  if (existing?.payload && existing.payload !== '{}' && Object.keys(incoming).length === 0) {
    return json({ error: 'Empty books were not saved over the records already on this account.' }, 409);
  }
  const now = Date.now();
  await context.env.DB.prepare(
    `INSERT INTO user_data (user_id, payload, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`
  )
    .bind(id, JSON.stringify(payload), now)
    .run();
  return json({ ok: true, updatedAt: now });
}
