import { describe, expect, it } from 'vitest';
import { onRequestPost as signup } from './signup';
import { onRequestPost as login } from './login';
import { onRequestGet as meGet } from './me';
import { onRequestGet as syncGet, onRequestPut as syncPut } from '../sync';
import type { AccountEnv, D1Database, D1Prepared } from '../../_lib/http';

interface UserRecord {
  id: string;
  email: string;
  display_name: string;
  created_at: number;
  password_hash: string | null;
  password_updated_at: number | null;
}

interface SessionRecord {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: number;
  created_at: number;
}

class MemoryD1 implements D1Database {
  users: UserRecord[] = [];
  sessions: SessionRecord[] = [];
  attempts: { action: string; subject: string; created_at: number }[] = [];
  data = new Map<string, { payload: string; updated_at: number }>();

  prepare(sql: string): D1Prepared {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    const bind = (...values: unknown[]): D1Prepared => {
      const first = async <T>(): Promise<T | null> => {
        if (normalized.startsWith('SELECT password_hash FROM users LIMIT 1')) return null;
        if (normalized.startsWith('SELECT id, email, display_name, password_hash FROM users WHERE email = ?')) {
          const found = this.users.find((user) => user.email === values[0]);
          return (found
            ? {
                id: found.id,
                email: found.email,
                display_name: found.display_name,
                password_hash: found.password_hash,
              }
            : null) as T | null;
        }
        if (normalized.startsWith('SELECT payload FROM user_data WHERE user_id = ?')) {
          const row = this.data.get(String(values[0]));
          return (row ? { payload: row.payload } : null) as T | null;
        }
        if (normalized.includes('FROM sessions JOIN users')) {
          const session = this.sessions.find((row) => row.token_hash === values[0]);
          if (!session) return null;
          const user = this.users.find((row) => row.id === session.user_id);
          if (!user) return null;
          return {
            id: user.id,
            email: user.email,
            display_name: user.display_name,
            password_hash: user.password_hash,
            expires_at: session.expires_at,
          } as T;
        }
        if (normalized.startsWith('SELECT user_id AS id, expires_at FROM sessions WHERE token_hash = ?')) {
          const session = this.sessions.find((row) => row.token_hash === values[0]);
          return (session ? { id: session.user_id, expires_at: session.expires_at } : null) as T | null;
        }
        if (normalized.startsWith('SELECT payload, updated_at FROM user_data WHERE user_id = ?')) {
          const row = this.data.get(String(values[0]));
          return (row || null) as T | null;
        }
        throw new Error(`Unhandled first SQL: ${normalized}`);
      };

      const all = async <T>() => {
        if (normalized.startsWith('SELECT id FROM auth_attempts')) {
          const [action, subject, since] = values as [string, string, number];
          return {
            results: this.attempts
              .filter((row) => row.action === action && row.subject === subject && row.created_at > since)
              .map((_, index) => ({ id: String(index) })) as T[],
          };
        }
        throw new Error(`Unhandled all SQL: ${normalized}`);
      };

      const run = async () => {
        if (normalized.startsWith('INSERT INTO users')) {
          const [id, email, display_name, created_at] = values as [string, string, string, number];
          if (this.users.some((user) => user.email === email)) throw new Error('UNIQUE constraint failed: users.email');
          this.users.push({
            id,
            email,
            display_name,
            created_at,
            password_hash: null,
            password_updated_at: null,
          });
          return { success: true };
        }
        if (normalized.startsWith('UPDATE users SET password_hash')) {
          const [password_hash, password_updated_at, id] = values as [string, number, string];
          const user = this.users.find((row) => row.id === id);
          if (user) {
            user.password_hash = password_hash;
            user.password_updated_at = password_updated_at;
          }
          return { success: true };
        }
        if (normalized.startsWith('INSERT INTO auth_attempts')) {
          const [, action, subject, created_at] = values as [string, string, string, number];
          this.attempts.push({ action, subject, created_at });
          return { success: true };
        }
        if (normalized.startsWith('INSERT INTO sessions')) {
          const [id, user_id, token_hash, expires_at, created_at] = values as [
            string,
            string,
            string,
            number,
            number,
          ];
          this.sessions.push({ id, user_id, token_hash, expires_at, created_at });
          return { success: true };
        }
        if (normalized.startsWith('INSERT INTO user_data')) {
          const [user_id, payload, updated_at] = values as [string, string, number];
          this.data.set(user_id, { payload, updated_at });
          return { success: true };
        }
        throw new Error(`Unhandled run SQL: ${normalized}`);
      };

      return { bind, first, all, run };
    };
    return bind();
  }
}

function envFor(db: MemoryD1): AccountEnv {
  return { DB: db, AUTH_CODE_PEPPER: 'pepper' };
}

function cookieFrom(response: Response): string {
  const header = response.headers.get('Set-Cookie') || '';
  return header.split(';')[0];
}

describe('password accounts', () => {
  it('signs up, restores the session, and keeps books on the account', async () => {
    const db = new MemoryD1();
    const env = envFor(db);
    const created = await signup({
      request: new Request('https://ziminvoice.com/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'Owner@Example.com',
          password: 'records1',
          displayName: 'Harare Supplies',
        }),
      }),
      env,
    });
    expect(created.status).toBe(200);
    const cookie = cookieFrom(created);
    expect(cookie.startsWith('ziminvoice_session=')).toBe(true);
    expect(db.users[0].password_hash?.startsWith('pbkdf2$')).toBe(true);
    expect(db.users[0].email).toBe('owner@example.com');

    const saved = await syncPut({
      request: new Request('https://ziminvoice.com/api/sync', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ invoices: [{ id: 'inv-1' }], clients: [{ id: 'c1' }] }),
      }),
      env,
    });
    expect(saved.status).toBe(200);

    const again = await login({
      request: new Request('https://ziminvoice.com/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'owner@example.com', password: 'records1' }),
      }),
      env,
    });
    expect(again.status).toBe(200);
    const loginBody = (await again.json()) as { hasData: boolean; user: { id: string } };
    expect(loginBody.hasData).toBe(true);

    const me = await meGet({
      request: new Request('https://ziminvoice.com/api/auth/me', {
        headers: { Cookie: cookieFrom(again) },
      }),
      env,
    });
    const meBody = (await me.json()) as { user: { hasPassword: boolean } | null };
    expect(meBody.user?.hasPassword).toBe(true);

    const books = await syncGet({
      request: new Request('https://ziminvoice.com/api/sync', {
        headers: { Cookie: cookieFrom(again) },
      }),
      env,
    });
    const booksBody = (await books.json()) as { payload: { invoices: { id: string }[] } };
    expect(booksBody.payload.invoices).toEqual([{ id: 'inv-1' }]);
  });

  it('rejects a weak password and a wrong login', async () => {
    const db = new MemoryD1();
    const env = envFor(db);
    const weak = await signup({
      request: new Request('https://ziminvoice.com/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'short', displayName: 'Ada' }),
      }),
      env,
    });
    expect(weak.status).toBe(400);

    await signup({
      request: new Request('https://ziminvoice.com/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'records1', displayName: 'Ada' }),
      }),
      env,
    });
    const wrong = await login({
      request: new Request('https://ziminvoice.com/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'records9' }),
      }),
      env,
    });
    expect(wrong.status).toBe(401);
  });
});
