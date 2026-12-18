import { getLocalSession, setLocalSession, type AuthSessionUser } from './localAuth';

const FIELDS = ['clients', 'inventory', 'invoices', 'quotations', 'payments', 'settings', 'payroll', 'expenses'] as const;

export type BooksSnapshot = Partial<Record<(typeof FIELDS)[number], unknown>>;

export interface AuthProviders {
  email?: boolean;
  google?: boolean;
}

export interface AuthMeResponse {
  user: { id: string; email: string; displayName: string } | null;
  providers?: AuthProviders;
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

export function writeLocalBooks(uid: string, payload: Record<string, unknown>) {
  suppressSync = true;
  try {
    for (const field of FIELDS) {
      if (payload[field] == null) continue;
      localStorage.setItem(`${field}_${uid}`, JSON.stringify(payload[field]));
    }
  } finally {
    suppressSync = false;
  }
}

/** Pick the browser books to upload when an email account is still empty. */
export function booksToMigrate(): { uid: string; snapshot: BooksSnapshot } | null {
  const current = getLocalSession();
  if (current) {
    const snapshot = snapshotLocalBooks(current.uid);
    if (Object.keys(snapshot).length) return { uid: current.uid, snapshot };
  }
  let best: { uid: string; snapshot: BooksSnapshot } | null = null;
  let bestCount = 0;
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index) || '';
    if (!key.startsWith('invoices_')) continue;
    const uid = key.slice('invoices_'.length);
    const snapshot = snapshotLocalBooks(uid);
    const count = Array.isArray(snapshot.invoices) ? snapshot.invoices.length : 0;
    if (count > bestCount) {
      best = { uid, snapshot };
      bestCount = count;
    }
  }
  return best;
}

let suppressSync = false;
let pushTimer = 0;

export function installAccountSync() {
  const original = localStorage.setItem.bind(localStorage);
  localStorage.setItem = (key: string, value: string) => {
    original(key, value);
    if (suppressSync) return;
    if (!FIELDS.some((field) => key.startsWith(`${field}_`))) return;
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(() => {
      void pushSignedInBooks();
    }, 800);
  };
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

/** Restore a cookie-backed Cloudflare session (e.g. after Google OAuth redirect) and sync books. */
export async function hydrateCloudSession(): Promise<AuthSessionUser | null> {
  const me = await fetchAuthMe();
  if (!me?.user?.id) return null;

  const prior = booksToMigrate();
  try {
    const remote = await fetch('/api/sync', { credentials: 'same-origin' });
    const contentType = remote.headers.get('content-type') || '';
    if (remote.ok && contentType.includes('application/json')) {
      const synced = (await remote.json()) as { payload?: Record<string, unknown> };
      const payload = synced.payload;
      if (payload && Object.keys(payload).length > 0) {
        writeLocalBooks(me.user.id, payload);
      } else if (prior && Object.keys(prior.snapshot).length > 0) {
        writeLocalBooks(me.user.id, prior.snapshot);
        await fetch('/api/sync', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(prior.snapshot),
        }).catch(() => undefined);
      }
    }
  } catch {
    /* keep the sign-in even if initial sync is temporarily unreachable */
  }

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
  const session = getLocalSession();
  if (!session) return;
  const body = await fetchAuthMe();
  if (!body?.user?.id || body.user.id !== session.uid) return;
  await fetch('/api/sync', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(snapshotLocalBooks(session.uid)),
  });
}
