'use client';

import type { ReactElement, ReactNode } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  GoogleAuthProvider,
  FacebookAuthProvider,
  OAuthProvider,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  getMultiFactorResolver,
  TotpMultiFactorGenerator,
  type MultiFactorError,
  type MultiFactorResolver,
} from 'firebase/auth';
import { auth, authEmulatorReady } from '@/lib/firebase/clientAuth';
import { ensureAuthServiceWorkerReady } from '@/lib/authServiceWorker';
import {
  clearDevelopmentAuthUser,
  createDevelopmentAuthUser,
  isDevelopmentAuthEnabled,
  isDevelopmentLogin,
  persistDevelopmentAuthUser,
  readStoredDevelopmentAuthUser,
} from '@/lib/devAuth';
import { clearSignInExpired } from '@/lib/signInExpiry';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  providerData?: ReadonlyArray<{
    providerId: string;
    email?: string | null;
    displayName?: string | null;
  }>;
  providerIds?: string[];
  metadata: {
    creationTime?: string;
    lastSignInTime?: string;
  };
}

export { formatSignInMethod } from '@/lib/authSignInMethod';

interface AuthContextType {
  user: AuthUser | null;
  initialUserId?: string | null;
  loading: boolean;
  login: (email: string, pass: string) => Promise<void>;
  signup: (email: string, pass: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithFacebook: () => Promise<void>;
  loginWithApple: () => Promise<void>;
  logout: () => Promise<void>;
  // Forces a fresh Firebase ID token, so a revoked or disabled account fails now, not when the
  // cached token expires up to an hour later. Rejects with the Firebase error.
  refreshIdToken: () => Promise<void>;
  /** Extracts a Firebase multi-factor resolver when sign-in raises auth/multi-factor-auth-required. */
  getMfaResolver?: (error: unknown) => MultiFactorResolver | null;
  /** Completes a pending TOTP second-factor sign-in challenge. */
  completeTotpSignIn?: (
    resolver: MultiFactorResolver,
    factorUid: string,
    verificationCode: string
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function toDevelopmentAuthUser(): AuthUser {
  const developmentUser = createDevelopmentAuthUser();

  return {
    uid: developmentUser.uid,
    email: developmentUser.email,
    displayName: developmentUser.displayName,
    emailVerified: true,
    photoURL: null,
    providerIds: ['password'],
    metadata: {},
  };
}

// Remove cookies minted by the previous transport while its migration fallback remains readable.
async function clearLegacyServerSession(): Promise<void> {
  try {
    const response = await fetch('/api/auth/session', { method: 'DELETE', keepalive: true });
    if (!response.ok) {
      console.warn('Legacy session cookie cleanup failed.', { status: response.status });
    }
  } catch (error) {
    console.warn('Legacy session cookie cleanup failed.', error);
  }
}

// A signed-in Firebase user the app cannot carry to the server is signed out again, so the
// client never keeps a Firebase session that every page treats as signed out.
async function prepareSignedInNavigation(): Promise<void> {
  try {
    await ensureAuthServiceWorkerReady();
  } catch (error) {
    if (auth) await signOut(auth).catch(() => undefined);
    throw error;
  }
}

export function AuthProvider({
  children,
  initialUserId = null,
}: {
  children: ReactNode;
  initialUserId?: string | null;
}): ReactElement {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Skip Firebase auth if not available
    if (!auth) {
      if (isDevelopmentAuthEnabled() && readStoredDevelopmentAuthUser()) {
        setUser(toDevelopmentAuthUser());
      }
      setLoading(false);
      return;
    }

    const currentAuth = auth;
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    let authStateVersion = 0;

    void authEmulatorReady.finally(() => {
      if (cancelled) return;
      unsubscribe = onAuthStateChanged(currentAuth, (firebaseUser) => {
        const version = ++authStateVersion;

        if (!firebaseUser) {
          setUser(null);
          setLoading(false);
          return;
        }

        void ensureAuthServiceWorkerReady()
          .then(() => {
            if (!cancelled && version === authStateVersion) {
              // A fresh sign-in ends any "sign in again" prompt left from the lapsed one.
              clearSignInExpired();
              const providerData = Array.isArray(firebaseUser.providerData)
                ? firebaseUser.providerData
                    .filter((provider): provider is NonNullable<typeof provider> =>
                      Boolean(provider?.providerId)
                    )
                    .map((provider) => ({
                      providerId: provider.providerId,
                      email: provider.email,
                      displayName: provider.displayName,
                    }))
                : [];
              const providerIds = providerData.map((provider) => provider.providerId);
              setUser({
                uid: firebaseUser.uid,
                email: firebaseUser.email,
                displayName: firebaseUser.displayName,
                photoURL: firebaseUser.photoURL,
                emailVerified: firebaseUser.emailVerified,
                providerData,
                providerIds,
                metadata: {
                  creationTime: firebaseUser.metadata?.creationTime,
                  lastSignInTime: firebaseUser.metadata?.lastSignInTime,
                },
              });
            }
          })
          .catch((error) => {
            if (!cancelled && version === authStateVersion) {
              setUser(null);
              console.error('Failed to prepare authenticated navigation:', error);
            }
          })
          .finally(() => {
            if (!cancelled && version === authStateVersion) {
              setLoading(false);
            }
          });
      });
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const login = useCallback(async (email: string, pass: string) => {
    if (!auth) {
      if (isDevelopmentLogin(email, pass)) {
        persistDevelopmentAuthUser();
        clearSignInExpired();
        setUser(toDevelopmentAuthUser());
        return;
      }
      throw new Error('Use the documented local development credentials.');
    }
    await authEmulatorReady;
    await signInWithEmailAndPassword(auth, email, pass);
    await prepareSignedInNavigation();
  }, []);

  const signup = useCallback(async (email: string, pass: string) => {
    if (!auth) throw new Error('Firebase Auth not available');
    await authEmulatorReady;
    const { user: created } = await createUserWithEmailAndPassword(auth, email, pass);
    // Not awaited: the account works without it, and account settings can send it again.
    void sendEmailVerification(created).catch((error: unknown) => {
      console.warn('Verification email not sent', error);
    });
    await prepareSignedInNavigation();
  }, []);

  const loginWithGoogle = useCallback(async () => {
    if (!auth) throw new Error('Firebase Auth not available');
    await authEmulatorReady;
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
    await prepareSignedInNavigation();
  }, []);

  const loginWithFacebook = useCallback(async () => {
    if (!auth) throw new Error('Firebase Auth not available');
    await authEmulatorReady;
    const provider = new FacebookAuthProvider();
    await signInWithPopup(auth, provider);
    await prepareSignedInNavigation();
  }, []);

  const loginWithApple = useCallback(async () => {
    if (!auth) throw new Error('Firebase Auth not available');
    await authEmulatorReady;
    const provider = new OAuthProvider('apple.com');
    provider.addScope('email');
    provider.addScope('name');
    await signInWithPopup(auth, provider);
    await prepareSignedInNavigation();
  }, []);

  // A deliberate sign-out is not an expired sign-in. The notice is cleared once signed out, so a
  // request refused while signing out does not raise it again.
  const logout = useCallback(async () => {
    if (!auth && isDevelopmentAuthEnabled()) {
      clearDevelopmentAuthUser();
      setUser(null);
      clearSignInExpired();
      return;
    }
    if (!auth) throw new Error('Firebase Auth not available');
    await clearLegacyServerSession();
    await signOut(auth);
    clearSignInExpired();
  }, []);

  const refreshIdToken = useCallback(async () => {
    if (!auth?.currentUser) return;
    await auth.currentUser.getIdToken(true);
  }, []);

  const getMfaResolver = useCallback((error: unknown): MultiFactorResolver | null => {
    const code = (error as { code?: unknown } | null)?.code;
    if (code !== 'auth/multi-factor-auth-required' || !auth) {
      return null;
    }
    try {
      return getMultiFactorResolver(auth, error as MultiFactorError);
    } catch {
      return null;
    }
  }, []);

  const completeTotpSignIn = useCallback(
    async (resolver: MultiFactorResolver, factorUid: string, verificationCode: string) => {
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(factorUid, verificationCode);
      await resolver.resolveSignIn(assertion);
      await prepareSignedInNavigation();
    },
    []
  );

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      initialUserId,
      loading,
      login,
      signup,
      loginWithGoogle,
      loginWithFacebook,
      loginWithApple,
      logout,
      refreshIdToken,
      getMfaResolver,
      completeTotpSignIn,
    }),
    [
      user,
      initialUserId,
      loading,
      login,
      signup,
      loginWithGoogle,
      loginWithFacebook,
      loginWithApple,
      logout,
      refreshIdToken,
      getMfaResolver,
      completeTotpSignIn,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
