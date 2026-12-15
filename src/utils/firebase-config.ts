/**
 * Resolve the public Firebase web config.
 * Prefer Vite env vars so a deploy can supply its own project without committing keys.
 * The checked-in JSON is used only when it is explicitly not a placeholder.
 */

export interface FirebasePublicConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  firestoreDatabaseId?: string;
}

export interface FirebaseFileConfig extends Partial<FirebasePublicConfig> {
  isPlaceholder?: boolean;
  apiKey?: string;
}

function clean(value: string | undefined): string {
  return (value || '').trim();
}

export function isUsableFirebaseApiKey(apiKey: string): boolean {
  if (!apiKey || apiKey.length < 20) return false;
  if (apiKey === 'placeholder-api-key') return false;
  if (apiKey.includes('YOUR_')) return false;
  if (apiKey.includes('...')) return false;
  return true;
}

export function resolveFirebaseConfig(
  env: {
    VITE_FIREBASE_API_KEY?: string;
    VITE_FIREBASE_AUTH_DOMAIN?: string;
    VITE_FIREBASE_PROJECT_ID?: string;
    VITE_FIREBASE_APP_ID?: string;
    VITE_FIREBASE_STORAGE_BUCKET?: string;
    VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
    VITE_FIREBASE_FIRESTORE_DATABASE_ID?: string;
  },
  file: FirebaseFileConfig | null | undefined
): FirebasePublicConfig | null {
  const fromEnv: FirebasePublicConfig = {
    apiKey: clean(env.VITE_FIREBASE_API_KEY),
    authDomain: clean(env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: clean(env.VITE_FIREBASE_PROJECT_ID),
    appId: clean(env.VITE_FIREBASE_APP_ID),
    storageBucket: clean(env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: clean(env.VITE_FIREBASE_MESSAGING_SENDER_ID),
    firestoreDatabaseId: clean(env.VITE_FIREBASE_FIRESTORE_DATABASE_ID) || '(default)',
  };

  if (
    isUsableFirebaseApiKey(fromEnv.apiKey) &&
    fromEnv.authDomain &&
    fromEnv.projectId &&
    fromEnv.appId
  ) {
    return fromEnv;
  }

  if (!file || file.isPlaceholder) return null;
  const apiKey = clean(file.apiKey);
  const authDomain = clean(file.authDomain);
  const projectId = clean(file.projectId);
  const appId = clean(file.appId);
  if (!isUsableFirebaseApiKey(apiKey) || !authDomain || !projectId || !appId) return null;

  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    storageBucket: clean(file.storageBucket),
    messagingSenderId: clean(file.messagingSenderId),
    firestoreDatabaseId: clean(file.firestoreDatabaseId) || '(default)',
  };
}
