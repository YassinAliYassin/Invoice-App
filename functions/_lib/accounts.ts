import { hashSecret, SESSION_TTL_MS } from '../../src/utils/otp';
import { hashPasswordRecord, passwordMatches, passwordProblem } from '../../src/utils/password';
import { json, readCookie, sessionCookie, type AccountEnv, type D1Database } from './http';

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_LOGIN_FAILURES = 8;
export const MAX_SIGNUPS_PER_IP_HOUR = 6;

export interface AccountUser {
  id: string;
  email: string;
  display_name: string;
  password_hash: string | null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function missingPasswordColumn(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /no such column/i.test(message) && /password_hash/i.test(message);
}

export async function readAccountUser(db: D1Database, email: string): Promise<AccountUser | null> {
  try {
    return await db
      .prepare('SELECT id, email, display_name, password_hash FROM users WHERE email = ?')
      .bind(email)
      .first<AccountUser>();
  } catch (error) {
    if (!missingPasswordColumn(error)) throw error;
    const legacy = await db
      .prepare('SELECT id, email, display_name FROM users WHERE email = ?')
      .bind(email)
      .first<{ id: string; email: string; display_name: string }>();
    return legacy ? { ...legacy, password_hash: null } : null;
  }
}

export async function passwordColumnsReady(db: D1Database): Promise<boolean> {
  try {
    await db.prepare('SELECT password_hash FROM users LIMIT 1').first();
    return true;
  } catch (error) {
    if (missingPasswordColumn(error)) return false;
    throw error;
  }
}

export async function tooManyAttempts(
  db: D1Database,
  action: string,
  subject: string,
  limit: number,
  windowMs: number,
  now: number
): Promise<boolean> {
  try {
    const rows = await db
      .prepare('SELECT id FROM auth_attempts WHERE action = ? AND subject = ? AND created_at > ?')
      .bind(action, subject, now - windowMs)
      .all<{ id: string }>();
    return (rows.results || []).length >= limit;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/no such table/i.test(message)) return false;
    throw error;
  }
}

export async function recordAttempt(
  db: D1Database,
  action: string,
  subject: string,
  now: number
): Promise<void> {
  try {
    await db
      .prepare('INSERT INTO auth_attempts (id, action, subject, created_at) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), action, subject, now)
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/no such table/i.test(message)) throw error;
  }
}

export async function accountHasData(db: D1Database, userId: string): Promise<boolean> {
  const data = await db
    .prepare('SELECT payload FROM user_data WHERE user_id = ?')
    .bind(userId)
    .first<{ payload: string }>();
  return Boolean(data?.payload && data.payload !== '{}');
}

export async function issueSession(
  env: AccountEnv,
  request: Request,
  user: { id: string; email: string; display_name: string },
  now: number
): Promise<Response> {
  const token = crypto.randomUUID() + crypto.randomUUID();
  const tokenHash = await hashSecret(env.AUTH_CODE_PEPPER || '', token);
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  )
    .bind(crypto.randomUUID(), user.id, tokenHash, now + SESSION_TTL_MS, now)
    .run();

  return json(
    {
      user: { id: user.id, email: user.email, displayName: user.display_name },
      hasData: await accountHasData(env.DB, user.id),
    },
    200,
    { 'Set-Cookie': sessionCookie(token, Math.floor(SESSION_TTL_MS / 1000), request) }
  );
}

export async function savePassword(
  db: D1Database,
  userId: string,
  password: string,
  now: number
): Promise<string | null> {
  const problem = passwordProblem(password);
  if (problem) return problem;
  const passwordHash = await hashPasswordRecord(password);
  await db
    .prepare('UPDATE users SET password_hash = ?, password_updated_at = ? WHERE id = ?')
    .bind(passwordHash, now, userId)
    .run();
  return null;
}

export async function checkPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  return passwordMatches(password, stored);
}

export interface SessionAccount {
  id: string;
  email: string;
  display_name: string;
}

/** Resolve the signed-in account from the session cookie. Returns null when signed out. */
export async function readSessionUser(
  request: Request,
  env: AccountEnv
): Promise<SessionAccount | null> {
  if (!env.DB || !env.AUTH_CODE_PEPPER) return null;
  const token = readCookie(request, 'ziminvoice_session');
  if (!token) return null;
  const tokenHash = await hashSecret(env.AUTH_CODE_PEPPER, token);
  let row: (SessionAccount & { expires_at: number }) | null = null;
  try {
    row = await env.DB.prepare(
      `SELECT users.id, users.email, users.display_name, sessions.expires_at
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ?`
    )
      .bind(tokenHash)
      .first<SessionAccount & { expires_at: number }>();
  } catch (error) {
    if (!missingPasswordColumn(error)) throw error;
    row = await env.DB.prepare(
      `SELECT users.id, users.email, users.display_name, sessions.expires_at
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ?`
    )
      .bind(tokenHash)
      .first<SessionAccount & { expires_at: number }>();
  }
  if (!row || row.expires_at < Date.now()) return null;
  return { id: row.id, email: row.email, display_name: row.display_name };
}
