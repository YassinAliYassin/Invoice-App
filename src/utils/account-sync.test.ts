import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSyncStatus, pushSignedInBooks, subscribeSyncStatus, syncSignedInBooks } from './account-sync';
import { setLocalSession } from './localAuth';

class MemoryStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

describe('account sync status', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: new MemoryStorage(),
    });
    vi.restoreAllMocks();
  });

  it('surfaces a plain-language error when PUT /api/sync returns 413', async () => {
    setLocalSession({
      uid: 'u-sync-1',
      email: 'a@example.com',
      displayName: 'Ada',
      emailVerified: true,
    });
    localStorage.setItem('clients_u-sync-1', JSON.stringify([{ id: 'c1', name: 'Acme' }]));

    const states: string[] = [];
    const unsubscribe = subscribeSyncStatus(() => states.push(getSyncStatus().state));

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/auth/me') {
          return new Response(JSON.stringify({ user: { id: 'u-sync-1', email: 'a@example.com', displayName: 'Ada' } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ error: 'The books are too large to sync.' }), {
          status: 413,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );

    await pushSignedInBooks();
    unsubscribe();

    expect(states).toContain('syncing');
    expect(getSyncStatus().state).toBe('error');
    expect(getSyncStatus().error).toBe('The books are too large to sync.');
  });

  it('marks status synced when PUT /api/sync succeeds', async () => {
    setLocalSession({
      uid: 'u-sync-2',
      email: 'a@example.com',
      displayName: 'Ada',
      emailVerified: true,
    });
    localStorage.setItem('clients_u-sync-2', JSON.stringify([{ id: 'c1', name: 'Acme' }]));

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/auth/me') {
          return new Response(JSON.stringify({ user: { id: 'u-sync-2', email: 'a@example.com', displayName: 'Ada' } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: true, updatedAt: 1234 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );

    await pushSignedInBooks();

    expect(getSyncStatus().state).toBe('synced');
    expect(getSyncStatus().error).toBeNull();
    expect(getSyncStatus().lastSyncedAt).toBeTypeOf('number');
  });

  it('reports an error when pushSignedInBooks cannot reach /api/auth/me', async () => {
    setLocalSession({
      uid: 'u-sync-3',
      email: 'a@example.com',
      displayName: 'Ada',
      emailVerified: true,
    });
    localStorage.setItem('clients_u-sync-3', JSON.stringify([{ id: 'c1', name: 'Acme' }]));

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/auth/me') {
          return new Response(JSON.stringify({ user: { id: 'u-sync-3', email: 'a@example.com', displayName: 'Ada' } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ok: true, updatedAt: 1234 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );
    await pushSignedInBooks();
    expect(getSyncStatus().state).toBe('synced');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      })
    );

    await pushSignedInBooks();
    expect(getSyncStatus().state).toBe('error');
    expect(getSyncStatus().error).toMatch(/unable to confirm your account/i);
  });

  it('reports authentication required when pushSignedInBooks sees an expired session', async () => {
    setLocalSession({
      uid: 'u-sync-4',
      email: 'a@example.com',
      displayName: 'Ada',
      emailVerified: true,
    });
    localStorage.setItem('clients_u-sync-4', JSON.stringify([{ id: 'c1', name: 'Acme' }]));

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/auth/me') {
          return new Response(JSON.stringify({ user: null, providers: { email: true } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        throw new Error(`Unexpected fetch ${url}`);
      })
    );

    await pushSignedInBooks();
    expect(getSyncStatus().state).toBe('error');
    expect(getSyncStatus().error).toMatch(/session expired/i);
  });

  it('reports an error when syncSignedInBooks cannot reach /api/auth/me', async () => {
    setLocalSession({
      uid: 'u-sync-5',
      email: 'a@example.com',
      displayName: 'Ada',
      emailVerified: true,
    });
    localStorage.setItem('clients_u-sync-5', JSON.stringify([{ id: 'c1', name: 'Acme' }]));

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/auth/me') {
          return new Response(JSON.stringify({ user: { id: 'u-sync-5', email: 'a@example.com', displayName: 'Ada' } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ payload: { clients: [{ id: 'c1' }] }, updatedAt: 9 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );
    await syncSignedInBooks();
    expect(getSyncStatus().state).toBe('synced');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      })
    );
    await syncSignedInBooks();
    expect(getSyncStatus().state).toBe('error');
    expect(getSyncStatus().error).toMatch(/unable to confirm your account/i);
  });

  it('reports authentication required when syncSignedInBooks sees an expired session', async () => {
    setLocalSession({
      uid: 'u-sync-6',
      email: 'a@example.com',
      displayName: 'Ada',
      emailVerified: true,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/auth/me') {
          return new Response(JSON.stringify({ user: null }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        throw new Error(`Unexpected fetch ${url}`);
      })
    );

    await syncSignedInBooks();
    expect(getSyncStatus().state).toBe('error');
    expect(getSyncStatus().error).toMatch(/session expired/i);
  });
});
