import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

/**
 * Lazily initializes firebase-admin only when verifying a Firebase ID token.
 * Avoiding top-level firebase-admin/app imports keeps serverless cold boot fast
 * and isolates unrelated routes (/health, password, OTP) from Firebase SDK loading.
 */
export async function verifyFirebaseIdToken(idToken: string) {
  const [{ initializeApp, getApps }, { getAuth }] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/auth'),
  ]);

  if (!getApps().length) {
    initializeApp({
      projectId: process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
    });
  }

  return getAuth().verifyIdToken(idToken);
}
