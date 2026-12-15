import { beforeEach, describe, expect, it } from 'vitest';
import { hashPassword, localSignIn, localSignUp } from './localAuth';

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

  it('hashes passwords with SHA-256 and does not store the raw password', async () => {
    const hash = await hashPassword('secret1');
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain('secret1');

    const session = await localSignUp('Owner@Example.com', 'secret1', 'Ada');
    expect(session.email).toBe('owner@example.com');
    const raw = localStorage.getItem('invoicestack_local_users') || '';
    expect(raw).toContain(hash);
    expect(raw).not.toContain('secret1');

    await expect(localSignIn('owner@example.com', 'wrong-pass')).rejects.toThrow(/password/i);
    const again = await localSignIn('owner@example.com', 'secret1');
    expect(again.uid).toBe(session.uid);
  });

  it('rejects a short password and a duplicate email', async () => {
    await expect(localSignUp('ada@example.com', '123', 'Ada')).rejects.toThrow(/6 characters/);
    await localSignUp('ada@example.com', 'secret1', 'Ada');
    await expect(localSignUp('ada@example.com', 'secret1', 'Ada')).rejects.toThrow(/already exists/);
  });
});
