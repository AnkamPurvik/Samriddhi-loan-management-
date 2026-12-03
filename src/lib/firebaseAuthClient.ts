import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedProvider: GoogleAuthProvider | null = null;

function ensureAuth(): { auth: Auth; provider: GoogleAuthProvider } {
  if (!cachedApp) {
    cachedApp = getApps()[0] || initializeApp(firebaseConfig);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  if (!cachedProvider) {
    cachedProvider = new GoogleAuthProvider();
    cachedProvider.setCustomParameters({ prompt: 'select_account' });
  }
  return { auth: cachedAuth, provider: cachedProvider };
}

/**
 * Lazy-loaded Google Sign-In helper (loads firebase/auth only on user click, never firebase/firestore).
 */
export async function signInWithGoogleAndGetIdToken(): Promise<string> {
  const { auth, provider } = ensureAuth();
  const cred = await signInWithPopup(auth, provider);
  return cred.user.getIdToken();
}

export async function signOutFirebaseIfLoaded(): Promise<void> {
  if (!cachedAuth) return;
  try {
    await firebaseSignOut(cachedAuth);
  } catch {
    // Ignore if user signed in via demo/OTP session
  }
}
