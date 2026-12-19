import { codeStillValid, hashSecret, MAX_CODE_ATTEMPTS } from '../../../src/utils/otp';
import {
  issueSession,
  normalizeEmail,
  passwordColumnsReady,
  readAccountUser,
  savePassword,
} from '../../_lib/accounts';
import { json, type AccountEnv } from '../../_lib/http';

interface CodeRow {
  id: string;
  code_hash: string;
  expires_at: number;
  attempts: number;
}

export async function onRequestPost(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_CODE_PEPPER) {
    return json({ error: 'Password reset is not configured on this host yet.' }, 503);
  }
  if (!(await passwordColumnsReady(env.DB))) {
    return json({ error: 'Password accounts need a database update on this host.' }, 503);
  }

  let body: { email?: string; code?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Enter the code from your email and a new password.' }, 400);
  }

  const email = normalizeEmail(String(body.email || ''));
  const code = String(body.code || '').trim();
  const password = String(body.password || '');
  if (!email || !/^\d{6}$/.test(code)) return json({ error: 'Enter the 6 digit code.' }, 400);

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

  const user = await readAccountUser(env.DB, email);
  if (!user) return json({ error: 'No account found with this email. Please sign up first.' }, 404);

  const saveError = await savePassword(env.DB, user.id, password, now);
  if (saveError) return json({ error: saveError }, 400);

  await env.DB.prepare('DELETE FROM email_codes WHERE email = ?').bind(email).run();
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run();
  return issueSession(env, request, user, now);
}
