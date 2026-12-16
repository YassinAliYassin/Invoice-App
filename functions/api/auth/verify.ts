import { codeStillValid, hashSecret, MAX_CODE_ATTEMPTS, SESSION_TTL_MS } from '../../../src/utils/otp';
import { json, sessionCookie, type AccountEnv } from '../../_lib/http';

interface CodeRow {
  id: string;
  code_hash: string;
  expires_at: number;
  attempts: number;
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
}

export async function onRequestPost(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_CODE_PEPPER) {
    return json({ error: 'Email sign-in is not configured on this host yet.' }, 503);
  }

  let body: { email?: string; code?: string; displayName?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Enter the code from your email.' }, 400);
  }
  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.code || '').trim();
  if (!email || !/^\d{6}$/.test(code)) {
    return json({ error: 'Enter the 6 digit code.' }, 400);
  }

  const now = Date.now();
  const row = await env.DB.prepare(
    'SELECT id, code_hash, expires_at, attempts FROM email_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1'
  )
    .bind(email)
    .first<CodeRow>();

  if (!row || !codeStillValid({ expiresAt: row.expires_at, now, attempts: row.attempts })) {
    return json({ error: 'That code is expired or no longer valid. Request a new one.' }, 400);
  }

  const expected = await hashSecret(env.AUTH_CODE_PEPPER, email, code);
  if (expected !== row.code_hash) {
    await env.DB.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?').bind(row.id).run();
    const left = MAX_CODE_ATTEMPTS - (row.attempts + 1);
    return json(
      { error: left > 0 ? `That code is wrong. ${left} tries left.` : 'Too many tries. Request a new code.' },
      400
    );
  }

  await env.DB.prepare('DELETE FROM email_codes WHERE email = ?').bind(email).run();

  let user = await env.DB.prepare('SELECT id, email, display_name FROM users WHERE email = ?')
    .bind(email)
    .first<UserRow>();
  if (!user) {
    const displayName = String(body.displayName || '').trim() || email.split('@')[0];
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO users (id, email, display_name, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, email, displayName.slice(0, 80), now)
      .run();
    user = { id, email, display_name: displayName.slice(0, 80) };
  }

  const token = crypto.randomUUID() + crypto.randomUUID();
  const tokenHash = await hashSecret(env.AUTH_CODE_PEPPER, token);
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(crypto.randomUUID(), user.id, tokenHash, now + SESSION_TTL_MS, now)
    .run();

  const data = await env.DB.prepare('SELECT payload FROM user_data WHERE user_id = ?')
    .bind(user.id)
    .first<{ payload: string }>();

  return json(
    {
      user: { id: user.id, email: user.email, displayName: user.display_name },
      hasData: Boolean(data?.payload && data.payload !== '{}'),
    },
    200,
    { 'Set-Cookie': sessionCookie(token, Math.floor(SESSION_TTL_MS / 1000)) }
  );
}
