import { getLocalSession, setLocalSession, type AuthSessionUser } from './localAuth';

const FIELDS = ['clients', 'inventory', 'invoices', 'quotations', 'payments', 'settings', 'payroll', 'expenses'] as const;

export type BooksSnapshot = Partial<Record<(typeof FIELDS)[number], unknown>>;

export interface AuthProviders {
  email?: boolean;
  google?: boolean;
  password?: boolean;
}

export interface AuthMeResponse {
  user: { id: string; email: string; displayName: string; hasPassword?: boolean } | null;
  providers?: AuthProviders;
}

function booksTimeKey(uid: string): string {
  return `books_updated_at_${uid}`;
}

export function booksWeight(snapshot: BooksSnapshot): number {
  let weight = 0;
  for (const field of FIELDS) {
    const value = snapshot[field];
    if (Array.isArray(value)) weight += value.length;
    else if (value && typeof value === 'object') weight += 1;
  }
  return weight;
}

export function readBooksUpdatedAt(uid: string): number {
  const raw = localStorage.getItem(booksTimeKey(uid));
  const value = raw ? Number(raw) : 0;
  return Number.isFinite(value) ? value : 0;
}

export function markBooksUpdated(uid: string, at = Date.now()): void {
  localStorage.setItem(booksTimeKey(uid), String(at));
}

export function snapshotLocalBooks(uid: string): BooksSnapshot {
  const snapshot: BooksSnapshot = {};
  for (const field of FIELDS) {
    const raw = localStorage.getItem(`${field}_${uid}`);
    if (!raw) continue;
    try {
      snapshot[field] = JSON.parse(raw);
    } catch {
      /* skip a damaged key */
    }
  }
  return snapshot;
}

export function writeLocalBooks(uid: string, payload: Record<string, unknown>, updatedAt = Date.now()) {
  suppressSync = true;
  try {
    for (const field of FIELDS) {
      if (payload[field] == null) continue;
      localStorage.setItem(`${field}_${uid}`, JSON.stringify(payload[field]));
    }
    localStorage.setItem(booksTimeKey(uid), String(updatedAt));
  } finally {
    suppressSync = false;
  }
}

function snapshotForUid(uid: string): { uid: string; snapshot: BooksSnapshot } | null {
  const snapshot = snapshotLocalBooks(uid);
  return booksWeight(snapshot) > 0 ? { uid, snapshot } : null;
}

/** Pick the browser books to upload when an email account is still empty. */
export function booksToMigrate(): { uid: string; snapshot: BooksSnapshot } | null {
  const current = getLocalSession();
  if (current) {
    const own = snapshotForUid(current.uid);
    if (own) return own;
  }
  let best: { uid: string; snapshot: BooksSnapshot } | null = null;
  let bestWeight = 0;
  const seen = new Set<string>();
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index) || '';
    const field = FIELDS.find((name) => key.startsWith(`${name}_`));
    if (!field) continue;
    const uid = key.slice(field.length + 1);
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    const snapshot = snapshotLocalBooks(uid);
    const weight = booksWeight(snapshot);
    if (weight > bestWeight) {
      best = { uid, snapshot };
      bestWeight = weight;
    }
  }
  return best;
}

export type SyncState = 'idle' | 'syncing' | 'synced' | 'error';

export interface SyncStatus {
  state: SyncState;
  lastSyncedAt: number | null;
  error: string | null;
}

let suppressSync = false;
let pushTimer = 0;
let accountSessionReady = false;
let syncStatus: SyncStatus = { state: 'idle', lastSyncedAt: null, error: null };
const syncListeners = new Set<() => void>();

function setSyncStatus(next: SyncStatus) {
  syncStatus = next;
  syncListeners.forEach((listener) => listener());
}

export function getSyncStatus(): SyncStatus {
  return syncStatus;
}

export function subscribeSyncStatus(listener: () => void): () => void {
  syncListeners.add(listener);
  return () => syncListeners.delete(listener);
}

export function installAccountSync() {
  const original = localStorage.setItem.bind(localStorage);
  localStorage.setItem = (key: string, value: string) => {
    original(key, value);
    if (suppressSync) return;
    const field = FIELDS.find((name) => key.startsWith(`${name}_`));
    if (!field) return;
    const uid = key.slice(field.length + 1);
    if (uid) original(booksTimeKey(uid), String(Date.now()));
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(() => {
      void pushSignedInBooks();
    }, 800);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncSignedInBooks();
  });
}

export async function fetchAuthMe(): Promise<AuthMeResponse | null> {
  let response: Response;
  try {
    response = await fetch('/api/auth/me', { credentials: 'same-origin' });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) return null;
  try {
    return (await response.json()) as AuthMeResponse;
  } catch {
    return null;
  }
}

async function readRemoteBooks(): Promise<{ payload: Record<string, unknown>; updatedAt: number } | null> {
  const remote = await fetch('/api/sync', { credentials: 'same-origin' });
  const contentType = remote.headers.get('content-type') || '';
  if (!remote.ok || !contentType.includes('application/json')) return null;
  const synced = (await remote.json()) as { payload?: Record<string, unknown>; updatedAt?: number };
  return { payload: synced.payload || {}, updatedAt: synced.updatedAt || 0 };
}

function cloudLocalSession() {
  const session = getLocalSession();
  if (!session || session.uid.startsWith('local_')) return null;
  return session;
}

function reportAuthLookupFailure(kind: 'unreachable' | 'expired') {
  setSyncStatus({
    ...syncStatus,
    state: 'error',
    error:
      kind === 'expired'
        ? 'Session expired. Sign in again to keep syncing.'
        : 'Unable to confirm your account right now. Changes remain saved in this browser.',
  });
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const body = (await response.json()) as { error?: string };
      if (body?.error) return body.error;
    }
  } catch {
    /* ignore non-JSON body */
  }
  if (response.status === 413) return 'Your books are too large to sync to the cloud account.';
  if (response.status === 401) return 'Session expired. Sign in again to keep syncing.';
  return `Cloud sync failed (HTTP ${response.status}). Changes remain saved in this browser.`;
}

async function uploadBooks(uid: string): Promise<boolean> {
  const snapshot = snapshotLocalBooks(uid);
  if (booksWeight(snapshot) === 0) return false;
  setSyncStatus({ ...syncStatus, state: 'syncing', error: null });
  try {
    const response = await fetch('/api/sync', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot),
    });
    if (response.ok) {
      const now = Date.now();
      markBooksUpdated(uid, now);
      setSyncStatus({ state: 'synced', lastSyncedAt: now, error: null });
      return true;
    }
    const message = await readErrorMessage(response);
    setSyncStatus({ ...syncStatus, state: 'error', error: message });
    return false;
  } catch {
    setSyncStatus({
      ...syncStatus,
      state: 'error',
      error: 'Unable to reach cloud sync right now. Changes remain saved in this browser.',
    });
    return false;
  }
}

/** Pull account books, or upload this browser's books when the account is still empty. */
export async function syncSignedInBooks(prior?: { uid: string; snapshot: BooksSnapshot } | null): Promise<void> {
  const me = await fetchAuthMe();
  if (!me) {
    if (cloudLocalSession()) reportAuthLookupFailure('unreachable');
    return;
  }
  if (!me.user?.id) {
    if (cloudLocalSession()) reportAuthLookupFailure('expired');
    return;
  }
  const uid = me.user.id;
  const local = snapshotLocalBooks(uid);
  const localWeight = booksWeight(local);
  const localAt = readBooksUpdatedAt(uid);

  setSyncStatus({ ...syncStatus, state: 'syncing', error: null });
  try {
    const remote = await readRemoteBooks();
    if (!remote) {
      setSyncStatus({
        ...syncStatus,
        state: 'error',
        error: 'Cloud sync is temporarily unavailable. Changes remain saved in this browser.',
      });
      return;
    }
    const remoteWeight = booksWeight(remote.payload);
    if (remoteWeight === 0) {
      if (localWeight > 0) {
        await uploadBooks(uid);
      } else if (prior && booksWeight(prior.snapshot) > 0) {
        writeLocalBooks(uid, prior.snapshot);
        await uploadBooks(uid);
      } else {
        setSyncStatus({ state: 'synced', lastSyncedAt: Date.now(), error: null });
      }
      return;
    }
    if (localWeight === 0 || remote.updatedAt >= localAt) {
      const syncedAt = remote.updatedAt || Date.now();
      writeLocalBooks(uid, remote.payload, syncedAt);
      setSyncStatus({ state: 'synced', lastSyncedAt: syncedAt, error: null });
      return;
    }
    await uploadBooks(uid);
  } catch {
    setSyncStatus({
      ...syncStatus,
      state: 'error',
      error: 'Unable to reach cloud sync right now. Changes remain saved in this browser.',
    });
  }
}

/** Restore a cookie-backed session and reconcile books with the account store. */
export async function hydrateCloudSession(): Promise<AuthSessionUser | null> {
  const me = await fetchAuthMe();
  if (!me?.user?.id) {
    accountSessionReady = false;
    return null;
  }

  const prior = booksToMigrate();
  await syncSignedInBooks(prior);
  accountSessionReady = true;

  const session: AuthSessionUser = {
    uid: me.user.id,
    email: me.user.email,
    displayName: me.user.displayName,
    emailVerified: true,
  };
  setLocalSession(session);
  return session;
}

export async function pushSignedInBooks(): Promise<void> {
  const session = cloudLocalSession();
  if (!session) return;
  const body = await fetchAuthMe();
  if (!body) {
    reportAuthLookupFailure('unreachable');
    return;
  }
  if (!body.user?.id || body.user.id !== session.uid) {
    reportAuthLookupFailure('expired');
    return;
  }
  accountSessionReady = true;
  await uploadBooks(session.uid);
}

export function accountSyncIsReady(): boolean {
  return accountSessionReady;
}

/** Finish a password, code, or reset response and keep any books already in this browser. */
export async function completeCloudSignIn(user: {
  id: string;
  email: string;
  displayName: string;
}): Promise<void> {
  const prior = booksToMigrate();
  setLocalSession({
    uid: user.id,
    email: user.email,
    displayName: user.displayName,
    emailVerified: true,
  });
  await syncSignedInBooks(prior);
}
