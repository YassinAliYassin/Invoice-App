import {
  checkPassword,
  issueSession,
  LOGIN_WINDOW_MS,
  MAX_LOGIN_FAILURES,
  normalizeEmail,
  passwordColumnsReady,
  readAccountUser,
  recordAttempt,
  tooManyAttempts,
  validEmail,
} from '../../_lib/accounts';
import { json, type AccountEnv } from '../../_lib/http';

export async function onRequestPost(context: { request: Request; env: AccountEnv }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB || !env.AUTH_CODE_PEPPER) {
    return json({ error: 'Account sign-in is not configured on this host yet.' }, 503);
  }

  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Enter your email and password.' }, 400);
  }

  const email = normalizeEmail(String(body.email || ''));
  const password = String(body.password || '');
  if (!validEmail(email) || !password) {
    return json({ error: 'Enter your email and password.' }, 400);
  }
  if (!(await passwordColumnsReady(env.DB))) {
    return json({ error: 'Password accounts need a database update on this host.' }, 503);
  }

  const now = Date.now();
  if (await tooManyAttempts(env.DB, 'login', email, MAX_LOGIN_FAILURES, LOGIN_WINDOW_MS, now)) {
    return json({ error: 'Too many sign-in attempts. Wait 15 minutes and try again.' }, 429);
  }

  const user = await readAccountUser(env.DB, email);
  if (user && !user.password_hash) {
    return json(
      {
        error:
          'This account does not have a password yet. Sign in with an email code, then set a password in Settings.',
      },
      400
    );
  }

  const ok = user ? await checkPassword(password, user.password_hash) : false;
  if (!user || !ok) {
    await recordAttempt(env.DB, 'login', email, now);
    return json({ error: 'Email or password is incorrect.' }, 401);
  }

  return issueSession(env, request, user, now);
}
