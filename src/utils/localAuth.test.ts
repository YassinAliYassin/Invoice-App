import { beforeEach, describe, expect, it } from 'vitest';
import { hashPassword, localSignIn, localSignUp } from './localAuth';
import { legacySha256 } from './password';

class MemoryStorage {
  private map = new Map<string, string>();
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

describe('localAuth', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: new MemoryStorage(),
    });
  });

  it('hashes passwords with a salt and does not store the raw password', async () => {
    const hash = await hashPassword('records1');
    expect(hash.startsWith('pbkdf2$')).toBe(true);
    expect(hash).not.toContain('records1');

    const session = await localSignUp('Owner@Example.com', 'records1', 'Ada');
    expect(session.email).toBe('owner@example.com');
    const raw = localStorage.getItem('invoicestack_local_users') || '';
    expect(raw).toContain('pbkdf2$');
    expect(raw).not.toContain('records1');

    await expect(localSignIn('owner@example.com', 'wrong-pass1')).rejects.toThrow(/password/i);
    const again = await localSignIn('owner@example.com', 'records1');
    expect(again.uid).toBe(session.uid);
  });

  it('upgrades an older browser password hash on the next sign-in', async () => {
    const legacy = await legacySha256('secret1');
    localStorage.setItem(
      'invoicestack_local_users',
      JSON.stringify([
        {
          uid: 'local_old',
          email: 'ada@example.com',
          displayName: 'Ada',
          passwordHash: legacy,
          emailVerified: true,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ])
    );
    const session = await localSignIn('ada@example.com', 'secret1');
    expect(session.uid).toBe('local_old');
    expect(localStorage.getItem('invoicestack_local_users') || '').toContain('pbkdf2$');
  });

  it('rejects a weak password and a duplicate email', async () => {
    await expect(localSignUp('ada@example.com', '123', 'Ada')).rejects.toThrow(/8 characters/);
    await localSignUp('ada@example.com', 'records1', 'Ada');
    await expect(localSignUp('ada@example.com', 'records1', 'Ada')).rejects.toThrow(/already exists/);
  });
});
