import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Verify Firebase initialization parameters and log a clear developer warning if missing
export const isFirebaseConfigured = Boolean(
  firebaseConfig && firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

if (!isFirebaseConfigured) {
  console.warn(
    '[Samriddhi Firebase Config Warning]: Missing authDomain or apiKey in firebase-applet-config.json. Please verify your Firebase environment setup.'
  );
}

const app = initializeApp(firebaseConfig);
export const FIRESTORE_DATABASE_ID =
  firebaseConfig.firestoreDatabaseId || '(default)';
export const db = getFirestore(app, FIRESTORE_DATABASE_ID);
export const auth = getAuth(app);

// Optional Analytics / App Check must stay disabled whenever measurementId or recaptchaSiteKey is empty.
export const isAnalyticsEnabled = Boolean(
  typeof window !== 'undefined' && firebaseConfig.measurementId?.trim()
);
export const isAppCheckEnabled = Boolean(
  typeof window !== 'undefined' && firebaseConfig.recaptchaSiteKey?.trim()
);

export async function initOptionalFirebaseServices(): Promise<void> {
  if (!isFirebaseConfigured || typeof window === 'undefined') return;
  if (isAnalyticsEnabled) {
    try {
      const { getAnalytics, isSupported } = await import('firebase/analytics');
      if (await isSupported()) {
        getAnalytics(app);
      }
    } catch (err) {
      console.warn('[Samriddhi Firebase Analytics]: skipped initialization:', err);
    }
  }
  if (isAppCheckEnabled) {
    try {
      const { initializeAppCheck, ReCaptchaV3Provider } = await import('firebase/app-check');
      initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(firebaseConfig.recaptchaSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch (err) {
      console.warn('[Samriddhi Firebase App Check]: skipped initialization:', err);
    }
  }
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * Standard Firebase Google Sign-In with Popup and automatic Redirect fallback
 * when browser cross-origin/iframe rules block popups.
 */
export async function handleGoogleSignIn(): Promise<FirebaseUser | null> {
  if (!isFirebaseConfigured) {
    console.warn(
      '[Samriddhi Auth Warning]: Firebase authDomain or apiKey is missing; cannot launch Google OAuth.'
    );
    throw new Error('Firebase authentication configuration is incomplete.');
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error: any) {
    // Handle browser cross-origin/iframe popup blocks with redirect fallback
    if (
      error?.code === 'auth/popup-blocked' ||
      error?.code === 'auth/popup-closed-by-user' ||
      error?.code === 'auth/cancelled-popup-request'
    ) {
      console.warn('Popup blocked; falling back to redirect flow.');
      await signInWithRedirect(auth, googleProvider);
      return null;
    } else {
      console.error('Firebase Auth Error:', error?.message || String(error));
      throw error;
    }
  }
}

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
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await getDocFromServer(doc(db, 'users', auth.currentUser.uid));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
