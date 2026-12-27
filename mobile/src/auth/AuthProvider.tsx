import {
  createUserWithEmailAndPassword,
  getMultiFactorResolver,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  TotpMultiFactorGenerator,
  updateProfile,
  type MultiFactorError,
  type MultiFactorResolver,
  type User,
} from 'firebase/auth';
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';

import { setSessionEndedHandler } from '~/api/client';
import { queryClient } from '~/api/queryClient';
import { auth } from '~/lib/firebase';
import { closeSocket } from '~/lib/socket';

import { forgetGoogleAccount, requestAppleSignIn, requestGoogleCredential } from './providers';

type SignInResult = 'signed-in' | 'needs-code' | 'cancelled';

interface AuthContextValue {
  user: User | null;
  /** True until the stored sign-in has been read, so no signed-out screen flashes first. */
  loading: boolean;
  /** Why the last sign-in ended when the coach did not sign out: the sign-in page says so. */
  ended: 'refused' | 'deleted' | null;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signInWithApple: () => Promise<SignInResult>;
  signInWithGoogle: () => Promise<SignInResult>;
  /** A sign-in answered `needs-code` and has not been finished. */
  codeWaiting: boolean;
  submitCode: (code: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Leaves after the server deleted the account, when no credential is left to clean up with. */
  leaveDeletedAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
/** A phone with no connection still signs out promptly. */
const CLEANUP_LIMIT_MS = 5_000;
const cleanups = new Set<() => Promise<void>>();

/** Work that needs the outgoing coach's credential, such as forgetting this phone's push token. */
export function onBeforeSignOut(cleanup: () => Promise<void>): () => void {
  cleanups.add(cleanup);
  return () => cleanups.delete(cleanup);
}

function requireAuth() {
  if (!auth) throw new Error('This build has no Firebase settings');
  return auth;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(auth !== null);
  const [ended, setEnded] = useState<AuthContextValue['ended']>(null);
  const [resolver, setResolver] = useState<MultiFactorResolver | null>(null);

  useEffect(() => {
    if (!auth) return;
    const current = auth;
    setSessionEndedHandler(() => {
      setEnded((current) => current ?? 'refused');
      void firebaseSignOut(current);
    });
    return onAuthStateChanged(current, (next) => {
      // One coach's leagues must never show under the next coach's sign-in.
      if (next) {
        setEnded(null);
      } else {
        queryClient.clear();
        closeSocket();
      }
      setUser(next);
      setLoading(false);
    });
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const attempt = async (run: () => Promise<unknown>): Promise<SignInResult> => {
      try {
        return (await run()) === null ? 'cancelled' : 'signed-in';
      } catch (error) {
        if ((error as { code?: string }).code !== 'auth/multi-factor-auth-required') throw error;
        setResolver(getMultiFactorResolver(requireAuth(), error as MultiFactorError));
        return 'needs-code';
      }
    };

    return {
      user,
      loading,
      ended,
      codeWaiting: resolver !== null,
      signIn: (email, password) =>
        attempt(() => signInWithEmailAndPassword(requireAuth(), email.trim(), password)),
      signInWithApple: () =>
        attempt(async () => {
          const { credential, displayName } = await requestAppleSignIn();
          const result = await signInWithCredential(requireAuth(), credential);
          if (displayName && !result.user.displayName) {
            await updateProfile(result.user, { displayName }).catch(() => undefined);
          }
          return result;
        }),
      signInWithGoogle: () =>
        attempt(async () => {
          const credential = await requestGoogleCredential();
          return credential && signInWithCredential(requireAuth(), credential);
        }),
      submitCode: async (code) => {
        const factor = resolver?.hints.find(
          (hint) => hint.factorId === TotpMultiFactorGenerator.FACTOR_ID
        );
        if (!resolver || !factor) throw new Error('No sign-in is waiting for a code');
        await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(factor.uid, code));
        setResolver(null);
      },
      signUp: async (email, password) => {
        const created = await createUserWithEmailAndPassword(requireAuth(), email.trim(), password);
        // The account works without it, and it can be sent again from Account.
        void sendEmailVerification(created.user).catch(() => undefined);
      },
      resetPassword: (email) => sendPasswordResetEmail(requireAuth(), email.trim()),
      signOut: async () => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const longEnough = new Promise((resolve) => {
          timer = setTimeout(resolve, CLEANUP_LIMIT_MS);
        });
        await Promise.race([
          Promise.allSettled([...cleanups].map((cleanup) => cleanup())),
          longEnough,
        ]);
        clearTimeout(timer);
        await forgetGoogleAccount();
        await firebaseSignOut(requireAuth());
      },
      leaveDeletedAccount: async () => {
        setEnded('deleted');
        await forgetGoogleAccount();
        await firebaseSignOut(requireAuth());
      },
    };
  }, [user, loading, ended, resolver]);

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const value = use(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
