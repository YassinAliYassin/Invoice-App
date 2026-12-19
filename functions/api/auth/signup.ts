import { passwordProblem } from '../../../src/utils/password';
import {
  issueSession,
  MAX_SIGNUPS_PER_IP_HOUR,
  normalizeEmail,
  passwordColumnsReady,
  readAccountUser,
  recordAttempt,
  savePassword,
  tooManyAttempts,
  validEmail,
} from '../../_lib/accounts';
import { clientIp, json, type AccountEnv } from '../../_lib/http';

export async function onRequestPost(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_CODE_PEPPER) {
    return json({ error: 'Account sign-up is not configured on this host yet.' }, 503);
  }

  let body: { email?: string; password?: string; displayName?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Enter your name, email, and password.' }, 400);
  }

  const email = normalizeEmail(String(body.email || ''));
  const password = String(body.password || '');
  const displayName = String(body.displayName || '').trim();
  if (!validEmail(email)) return json({ error: 'Enter a valid email address.' }, 400);
  if (!displayName) return json({ error: 'Enter your name or business name.' }, 400);
  const problem = passwordProblem(password);
  if (problem) return json({ error: problem }, 400);

  if (!(await passwordColumnsReady(env.DB))) {
    return json({ error: 'Password accounts need a database update on this host.' }, 503);
  }

  const now = Date.now();
  const ip = clientIp(request).slice(0, 80) || 'unknown';
  if (await tooManyAttempts(env.DB, 'signup', ip, MAX_SIGNUPS_PER_IP_HOUR, 60 * 60 * 1000, now)) {
    return json({ error: 'Too many accounts were created from this network. Try again later.' }, 429);
  }

  const existing = await readAccountUser(env.DB, email);
  if (existing?.password_hash) {
    return json({ error: 'An account with this email already exists. Please log in.' }, 409);
  }
  if (existing) {
    return json(
      {
        error:
          'This email already has an account. Sign in with an email code, then set a password in Settings.',
      },
      409
    );
  }

  const id = crypto.randomUUID();
  try {
    await env.DB.prepare(
      'INSERT INTO users (id, email, display_name, created_at) VALUES (?, ?, ?, ?)'
    )
      .bind(id, email, displayName.slice(0, 80), now)
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/UNIQUE/i.test(message)) {
      return json({ error: 'An account with this email already exists. Please log in.' }, 409);
    }
    throw error;
  }

  const saveError = await savePassword(env.DB, id, password, now);
  if (saveError) return json({ error: saveError }, 400);
  await recordAttempt(env.DB, 'signup', ip, now);

  return issueSession(env, request, { id, email, display_name: displayName.slice(0, 80) }, now);
}
