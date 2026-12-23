import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { clampString } from './validation';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  authError: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

const inFlightProfiles = new Map<string, Promise<void>>();
const syncedProfileUids = new Set<string>();

async function syncUserProfile(firebaseUser: User): Promise<void> {
  if (!firebaseUser.email || !firebaseUser.emailVerified) {
    return;
  }
  const uid = firebaseUser.uid;
  if (syncedProfileUids.has(uid)) {
    return;
  }
  const existingPromise = inFlightProfiles.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async () => {
    const profileRef = doc(db, 'users', uid);
    let exists = false;
    try {
      const snap = await getDoc(profileRef);
      exists = snap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${uid}`);
    }

    if (exists) {
      syncedProfileUids.add(uid);
      return;
    }

    const displayName =
      clampString(firebaseUser.displayName || '', 80) ||
      clampString(firebaseUser.email!.split('@')[0] || 'Operator', 80);

    try {
      await setDoc(profileRef, {
        uid,
        displayName,
        email: clampString(firebaseUser.email!, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      syncedProfileUids.add(uid);
    } catch (error) {
      // If another tab or listener created the profile concurrently, verify it exists
      // before surfacing a genuine permission failure.
      try {
        const retrySnap = await getDoc(profileRef);
        if (retrySnap.exists()) {
          syncedProfileUids.add(uid);
          return;
        }
      } catch {
        // Fall through to structured CREATE error reporting.
      }
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }
  })().finally(() => {
    inFlightProfiles.delete(uid);
  });

  inFlightProfiles.set(uid, task);
  return task;
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void syncUserProfile(nextUser).catch((err) => {
          console.error('Failed to sync operator profile:', err);
          setAuthError('Could not initialize your operator profile. Please refresh and try again.');
        });
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      // Profile sync is handled once by onAuthStateChanged to prevent concurrent create/update races.
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in popup closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Browser blocked the sign-in popup. Please allow popups for this site.');
      } else {
        setAuthError('Unable to sign in with Google right now. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        authError,
        signingIn,
        signInWithGoogle,
        logout,
        getIdToken,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebaseAuth(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseProvider.');
  }
  return ctx;
}
