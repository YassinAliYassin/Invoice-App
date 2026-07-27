import { beforeEach, describe, expect, it } from 'vitest';
import {
  hashPassword,
  verifyPassword,
  localSignUp,
  localSignIn,
  findLocalUserByEmail,
} from './localAuth';

// Minimal localStorage so the module under test can run outside a browser.
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  clear() {
    this.store.clear();
  }
}

const storage = new MemoryStorage();
globalThis.localStorage = storage as unknown as Storage;

async function legacySha256(password: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(password)
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

describe('password hashing', () => {
  it('stores a salted PBKDF2 hash, never the password', async () => {
    const stored = await hashPassword('correct horse battery');
    const [scheme, iterations, salt, hash] = stored.split('$');
    expect(scheme).toBe('pbkdf2');
    expect(Number(iterations)).toBeGreaterThanOrEqual(210_000);
    expect(salt).toHaveLength(32);
    expect(hash).toHaveLength(64);
    expect(stored).not.toContain('correct horse battery');
  });

  it('salts each hash, so identical passwords do not collide', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });

  it('accepts the right password and rejects the wrong one', async () => {
    const stored = await hashPassword('s3cret-pass');
    expect((await verifyPassword('s3cret-pass', stored)).valid).toBe(true);
    expect((await verifyPassword('s3cret-pas', stored)).valid).toBe(false);
    expect((await verifyPassword('', stored)).valid).toBe(false);
  });

  it('still verifies legacy unsalted SHA-256 hashes, and flags them for rehash', async () => {
    const legacy = await legacySha256('old-password');
    expect(await verifyPassword('old-password', legacy)).toEqual({
      valid: true,
      needsRehash: true,
    });
    expect((await verifyPassword('wrong', legacy)).valid).toBe(false);
  });

  it('rejects a malformed stored hash instead of throwing', async () => {
    expect(await verifyPassword('anything', 'pbkdf2$notanumber$$')).toEqual({
      valid: false,
      needsRehash: false,
    });
  });
});

describe('local accounts', () => {
  beforeEach(() => storage.clear());

  it('signs a user up and back in', async () => {
    await localSignUp('Owner@Example.com ', 'hunter22', 'Acme Ltd');
    const session = await localSignIn('owner@example.com', 'hunter22');
    expect(session.email).toBe('owner@example.com');
    expect(session.displayName).toBe('Acme Ltd');
  });

  it('rejects a duplicate email regardless of casing', async () => {
    await localSignUp('owner@example.com', 'hunter22', 'Acme');
    await expect(
      localSignUp('OWNER@example.com', 'other-pass', 'Acme Again')
    ).rejects.toThrow(/already exists/i);
  });

  it('rejects a wrong password', async () => {
    await localSignUp('owner@example.com', 'hunter22', 'Acme');
    await expect(localSignIn('owner@example.com', 'hunter23')).rejects.toThrow(
      /incorrect password/i
    );
  });

  it('upgrades a legacy hash to PBKDF2 on the next successful sign-in', async () => {
    await localSignUp('owner@example.com', 'hunter22', 'Acme');
    const users = JSON.parse(storage.getItem('invoicestack_local_users')!);
    users[0].passwordHash = await legacySha256('hunter22');
    storage.setItem('invoicestack_local_users', JSON.stringify(users));

    await localSignIn('owner@example.com', 'hunter22');

    expect(findLocalUserByEmail('owner@example.com')!.passwordHash).toMatch(
      /^pbkdf2\$/
    );
    await expect(localSignIn('owner@example.com', 'hunter22')).resolves.toBeTruthy();
  });
});
