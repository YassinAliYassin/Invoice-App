import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  collection,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from './firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

// Check if credentials are correct or placeholder
const isRealFirebase =
  firebaseConfig &&
  !(firebaseConfig as { isPlaceholder?: boolean }).isPlaceholder &&
  firebaseConfig.apiKey !== 'placeholder-api-key';

let app: ReturnType<typeof initializeApp> | null = null;
let database: ReturnType<typeof getFirestore> | null = null;
let firebaseAuth: ReturnType<typeof getAuth> | null = null;

if (isRealFirebase) {
  try {
    app = initializeApp(firebaseConfig);
    const dbId =
      (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
      '(default)';
    database = getFirestore(app, dbId);
    firebaseAuth = getAuth(app);
    console.log('Firebase initialized successfully with config:', firebaseConfig.projectId);
  } catch (error) {
    console.error('Failed to initialize real Firebase:', error);
  }
}

export const db = database;
export const auth = firebaseAuth;
export const isCloudSyncEnabled = isRealFirebase && !!db;

const OPERATION_LABELS: Record<OperationType, string> = {
  [OperationType.CREATE]: 'save',
  [OperationType.UPDATE]: 'update',
  [OperationType.DELETE]: 'delete',
  [OperationType.LIST]: 'load',
  [OperationType.GET]: 'load',
  [OperationType.WRITE]: 'save',
};

/**
 * Log the full diagnostic for a Firestore failure and return a sentence that is
 * safe to show a user.
 *
 * This deliberately does not throw: it is also used as an `onSnapshot` error
 * callback, where throwing escapes into Firebase's listener and takes down the
 * subscription instead of surfacing anything.
 */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): string {
  const message = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: message,
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));

  const what = path ? path.split('/')[0] : 'your data';
  const action = OPERATION_LABELS[operationType] || 'sync';

  if (/permission|insufficient/i.test(message)) {
    return `Could not ${action} ${what} — the server rejected the request. Sign out and back in, or check your Firestore rules.`;
  }
  if (/offline|network|unavailable/i.test(message)) {
    return `Could not ${action} ${what} — you appear to be offline. Changes will retry when the connection is back.`;
  }
  return `Could not ${action} ${what}: ${message}`;
}

export async function testConnection() {
  if (!isCloudSyncEnabled || !db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();

export { isRealFirebase };
export {
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  collection,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
};
export type { FirebaseUser };
