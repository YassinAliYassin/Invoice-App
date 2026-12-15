import { initializeApp, type FirebaseApp } from 'firebase/app';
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
  type Auth,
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
  type Firestore,
} from 'firebase/firestore';
import type { FirebasePublicConfig } from './utils/firebase-config';

export type { User as FirebaseUser } from 'firebase/auth';

export interface FirebaseSdk {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  signInWithPopup: typeof signInWithPopup;
  GoogleAuthProvider: typeof GoogleAuthProvider;
  signOut: typeof signOut;
  onAuthStateChanged: typeof onAuthStateChanged;
  createUserWithEmailAndPassword: typeof createUserWithEmailAndPassword;
  signInWithEmailAndPassword: typeof signInWithEmailAndPassword;
  updateProfile: typeof updateProfile;
  sendPasswordResetEmail: typeof sendPasswordResetEmail;
  collection: typeof collection;
  getDocs: typeof getDocs;
  setDoc: typeof setDoc;
  updateDoc: typeof updateDoc;
  deleteDoc: typeof deleteDoc;
  doc: typeof doc;
  getDoc: typeof getDoc;
  onSnapshot: typeof onSnapshot;
}

async function probeConnection(database: Firestore) {
  try {
    await getDocFromServer(doc(database, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

/** Load and initialise Firebase. Imported only when a real config is present. */
export function initFirebase(config: FirebasePublicConfig): FirebaseSdk {
  const app = initializeApp(config);
  const dbId = config.firestoreDatabaseId || '(default)';
  const database = getFirestore(app, dbId);
  const firebaseAuth = getAuth(app);
  console.log('Firebase initialized successfully with config:', config.projectId);
  void probeConnection(database);
  return {
    app,
    auth: firebaseAuth,
    db: database,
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
  };
}
