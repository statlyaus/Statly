import { getFirestore } from 'firebase-admin/firestore';

import { adminApp } from './firebaseAdmin';

/**
 * Firestore for the local-stack scripts. The web server never reads it, and loading the SDK adds
 * over 100 ms to a cold start, so it stays out of `firebaseAdmin.ts`.
 */
if (!adminApp) {
  throw new Error(
    '[firebaseAdmin] Firestore is unavailable because Firebase Admin integration is disabled.'
  );
}

export const adminDb = getFirestore(adminApp);
