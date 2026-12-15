import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import firebaseFile from './firebase-applet-config.json';
import { resolveFirebaseConfig } from './utils/firebase-config';
import type { FirebaseSdk } from './firebase-sdk';

export type { FirebaseUser } from './firebase-sdk';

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

const firebaseConfig = resolveFirebaseConfig(import.meta.env, firebaseFile);

/** True when env or the checked-in file has a usable Firebase web config. */
export const isRealFirebase = firebaseConfig !== null;

/**
 * Cloud sync is available only with a real config. The Firebase SDK itself
 * stays out of the initial download until ensureFirebase() runs.
 */
export const isCloudSyncEnabled = isRealFirebase;

export let auth: Auth | null = null;
export let db: Firestore | null = null;

let sdk: FirebaseSdk | null = null;
let pending: Promise<FirebaseSdk | null> | null = null;

/**
 * Dynamically import Firebase when a project is configured.
 * Returns null in local-only mode (no VITE_FIREBASE_* and a placeholder file).
 */
export function ensureFirebase(): Promise<FirebaseSdk | null> {
  if (!firebaseConfig) return Promise.resolve(null);
  if (sdk) return Promise.resolve(sdk);
  if (!pending) {
    const config = firebaseConfig;
    pending = import('./firebase-sdk')
      .then((mod) => {
        sdk = mod.initFirebase(config);
        auth = sdk.auth;
        db = sdk.db;
        return sdk;
      })
      .catch((error) => {
        console.error('Failed to initialize real Firebase:', error);
        pending = null;
        return null;
      });
  }
  return pending;
}

function requiredSdk(): FirebaseSdk {
  if (!sdk) {
    throw new Error('Firebase is not ready');
  }
  return sdk;
}

function delegate(name: keyof FirebaseSdk) {
  return (...args: any[]) => {
    const fn = requiredSdk()[name];
    return (fn as (...inner: any[]) => any)(...args);
  };
}

export function createGoogleAuthProvider() {
  const Provider = requiredSdk().GoogleAuthProvider;
  return new Provider();
}

export const signInWithPopup = delegate('signInWithPopup');
export const signOut = delegate('signOut');
export const onAuthStateChanged = delegate('onAuthStateChanged');
export const createUserWithEmailAndPassword = delegate('createUserWithEmailAndPassword');
export const signInWithEmailAndPassword = delegate('signInWithEmailAndPassword');
export const updateProfile = delegate('updateProfile');
export const sendPasswordResetEmail = delegate('sendPasswordResetEmail');
export const collection = delegate('collection');
export const getDocs = delegate('getDocs');
export const setDoc = delegate('setDoc');
export const updateDoc = delegate('updateDoc');
export const deleteDoc = delegate('deleteDoc');
export const doc = delegate('doc');
export const getDoc = delegate('getDoc');
export const onSnapshot = delegate('onSnapshot');

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid || 'mock-user',
      email: auth?.currentUser?.email || 'mock-email@example.com',
      emailVerified: auth?.currentUser?.emailVerified || false,
      isAnonymous: auth?.currentUser?.isAnonymous || false,
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
