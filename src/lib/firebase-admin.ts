import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

export const ADMIN_FIRESTORE_DATABASE_ID =
  process.env.FIREBASE_DATABASE_ID ||
  firebaseConfig.firestoreDatabaseId ||
  '(default)';

async function ensureAdminApp() {
  const { initializeApp, getApps } = await import('firebase-admin/app');
  if (!getApps().length) {
    initializeApp({
      projectId: process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
    });
  }
}

/**
 * Lazily initializes firebase-admin only when verifying a Firebase ID token.
 * Avoiding top-level firebase-admin/app imports keeps serverless cold boot fast
 * and isolates unrelated routes (/health, password, OTP) from Firebase SDK loading.
 */
export async function verifyFirebaseIdToken(idToken: string) {
  await ensureAdminApp();
  const { getAuth } = await import('firebase-admin/auth');
  return getAuth().verifyIdToken(idToken);
}

/**
 * Returns the named Admin Firestore instance aligned with firebase-applet-config.json.
 */
export async function getAdminFirestore() {
  await ensureAdminApp();
  const { getFirestore } = await import('firebase-admin/firestore');
  return getFirestore(ADMIN_FIRESTORE_DATABASE_ID);
}
