/**
 * Local multi-user auth for offline / non-Firebase mode.
 *
 * Passwords are stored as salted PBKDF2-SHA256 hashes (browser Web Crypto).
 * Accounts created before this change hold a bare SHA-256 digest; those still
 * verify and are re-hashed to PBKDF2 on the next successful sign-in.
 */

export interface LocalUser {
  uid: string;
  email: string;
  displayName: string;
  passwordHash: string;
  photoURL?: string | null;
  emailVerified: boolean;
  createdAt: string;
}

export interface AuthSessionUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
  emailVerified: boolean;
}

const USERS_KEY = 'invoicestack_local_users';
const SESSION_KEY = 'invoicestack_local_session';

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const PBKDF2_ITERATIONS = 210_000;
const PBKDF2_KEY_BITS = 256;

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** Length-independent comparison so a wrong password leaks no timing signal. */
function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Legacy format: a bare SHA-256 hex digest, no salt, one round. */
async function legacyHash(password: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(password)
  );
  return toHex(digest);
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    PBKDF2_KEY_BITS
  );
  return toHex(bits);
}

/** Hash a password for storage: `pbkdf2$<iterations>$<saltHex>$<hashHex>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(salt)}$${hash}`;
}

/** Verify against either the PBKDF2 format or a legacy SHA-256 digest. */
export async function verifyPassword(
  password: string,
  stored: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (stored.startsWith('pbkdf2$')) {
    const [, iterationsRaw, saltHex, hashHex] = stored.split('$');
    const iterations = parseInt(iterationsRaw, 10);
    if (!Number.isFinite(iterations) || !saltHex || !hashHex) {
      return { valid: false, needsRehash: false };
    }
    const candidate = await derive(password, fromHex(saltHex), iterations);
    return {
      valid: constantTimeEquals(candidate, hashHex),
      needsRehash: iterations < PBKDF2_ITERATIONS,
    };
  }

  const candidate = await legacyHash(password);
  const valid = constantTimeEquals(candidate, stored);
  return { valid, needsRehash: valid };
}

function loadUsers(): LocalUser[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    return raw ? (JSON.parse(raw) as LocalUser[]) : [];
  } catch {
    return [];
  }
}

function saveUsers(users: LocalUser[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function toSessionUser(user: LocalUser): AuthSessionUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL ?? null,
    emailVerified: user.emailVerified,
  };
}

export function getLocalSession(): AuthSessionUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthSessionUser) : null;
  } catch {
    return null;
  }
}

export function setLocalSession(user: AuthSessionUser | null) {
  if (user) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

export function findLocalUserByEmail(email: string): LocalUser | undefined {
  const normalized = normalizeEmail(email);
  return loadUsers().find((u) => u.email === normalized);
}

export async function localSignUp(
  email: string,
  password: string,
  displayName: string
): Promise<AuthSessionUser> {
  const normalized = normalizeEmail(email);
  if (!normalized || !normalized.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  if (!displayName.trim()) {
    throw new Error('Please enter your name or business name.');
  }

  const users = loadUsers();
  if (users.some((u) => u.email === normalized)) {
    throw new Error('An account with this email already exists. Please log in instead.');
  }

  const passwordHash = await hashPassword(password);
  const user: LocalUser = {
    uid: 'local_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    email: normalized,
    displayName: displayName.trim(),
    passwordHash,
    photoURL: null,
    emailVerified: true,
    createdAt: new Date().toISOString(),
  };

  users.push(user);
  saveUsers(users);

  const session = toSessionUser(user);
  setLocalSession(session);
  return session;
}

export async function localSignIn(
  email: string,
  password: string
): Promise<AuthSessionUser> {
  const normalized = normalizeEmail(email);
  const user = findLocalUserByEmail(normalized);
  if (!user) {
    throw new Error('No account found with this email. Please sign up first.');
  }

  const { valid, needsRehash } = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new Error('Incorrect password. Please try again.');
  }

  if (needsRehash) {
    const upgraded = await hashPassword(password);
    saveUsers(
      loadUsers().map((u) =>
        u.uid === user.uid ? { ...u, passwordHash: upgraded } : u
      )
    );
  }

  const session = toSessionUser(user);
  setLocalSession(session);
  return session;
}

export function localSignOut() {
  setLocalSession(null);
}

export async function localResetPasswordHint(email: string): Promise<string> {
  const user = findLocalUserByEmail(email);
  if (!user) {
    throw new Error('No account found with this email.');
  }
  return (
    'Local mode does not send emails. Sign up again with a new password after removing this account from browser storage, ' +
    'or contact support if you used cloud mode previously.'
  );
}
