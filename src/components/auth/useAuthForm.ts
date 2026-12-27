'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { MultiFactorResolver } from 'firebase/auth';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { useNotification } from '@/hooks/useNotification';
// Downloads Firebase Auth with the sign-in page, so a sign-in pop-up opens on the tap itself. Safari
// blocks one that opens after a wait.
import '@/lib/firebase/clientAuthSdk';
import { toSafeRedirect } from '@/lib/safeRedirect';
import { isEndedSessionError } from '@/lib/signInExpiry';
import {
  clearLoginAutoRedirect,
  isRepeatLoginAutoRedirect,
  recordLoginAutoRedirect,
} from '@/lib/loginLoopGuard';
import {
  authErrorMessage,
  type AuthFormProps,
  type FormValidation,
  SESSION_CHECK_FAILED_MESSAGE,
  SESSION_ENDED_MESSAGE,
} from '@/components/auth/authFormHelpers';
import { stashPendingMigrationImportHash } from '@/lib/leagues/migrationImportHash';

import { validateEmail, validatePassword } from './authFormValidation';

export interface PendingMfaChallenge {
  resolver: MultiFactorResolver;
  factorUid: string;
  displayName: string | null;
}

/** Sign-in and sign-up state: validation, submit, social sign-in, session check and sign-out. */
export function useAuthForm({
  initialMode = 'login',
  onSuccess,
  className = '',
  nextUrl,
  autoRedirectIfAuthenticated = false,
  showModeSwitch = true,
}: AuthFormProps) {
  const {
    login,
    signup,
    user,
    logout,
    loginWithGoogle,
    loginWithFacebook,
    loading,
    loginWithApple,
    refreshIdToken,
    getMfaResolver,
    completeTotpSignIn,
  } = useAuth();
  const router = useRouter();
  const { notification, showNotification, hideNotification } = useNotification();
  const hasStartedRedirect = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);

  // Form state
  const [isSignup, setIsSignup] = useState(initialMode === 'signup');
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isAppleLoading, setIsAppleLoading] = useState(false);
  const [isGithubLoading, setIsGithubLoading] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState<PendingMfaChallenge | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [isVerifyingMfa, setIsVerifyingMfa] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionCheck, setSessionCheck] = useState<'checking' | 'failed' | 'ended'>('checking');
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [touched, setTouched] = useState({
    email: false,
    password: false,
  });
  const [validation, setValidation] = useState<FormValidation>({
    email: { isValid: true, message: '' },
    password: { isValid: true, message: '' },
  });

  // Real-time validation
  useEffect(() => {
    const emailValidation = validateEmail(email);
    const passwordValidation = validatePassword(password, isSignup);

    setValidation({
      email: emailValidation,
      password: passwordValidation,
    });
  }, [email, password, isSignup]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash.includes('import=')) {
      stashPendingMigrationImportHash(window.location.hash);
    }
  }, []);

  const appendPendingImportHash = (destination: string): string => {
    if (
      typeof window !== 'undefined' &&
      !destination.includes('#') &&
      window.location.hash.includes('import=')
    ) {
      return `${destination}${window.location.hash}`;
    }
    return destination;
  };

  const redirectAfterAuthentication = () => {
    const destination = toSafeRedirect(nextUrl);
    if (destination) {
      hasStartedRedirect.current = true;
      router.replace(appendPendingImportHash(destination));
      return;
    }

    onSuccess?.();
  };

  const tryStartMfaChallenge = (err: unknown): boolean => {
    const code = (err as { code?: unknown } | null)?.code;
    if (code !== 'auth/multi-factor-auth-required') {
      return false;
    }
    const resolver = getMfaResolver?.(err) ?? null;
    if (!resolver || resolver.hints.length === 0) {
      return false;
    }
    const totpHint = resolver.hints.find((hint) => hint.factorId === 'totp') ?? resolver.hints[0];
    setMfaChallenge({
      resolver,
      factorUid: totpHint.uid,
      displayName: totpHint.displayName ?? null,
    });
    setMfaCode('');
    setError(null);
    return true;
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallenge || !completeTotpSignIn) return;
    const digits = mfaCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setError('Enter the 6-digit code from your authenticator app.');
      return;
    }

    setError(null);
    setIsVerifyingMfa(true);
    try {
      await completeTotpSignIn(mfaChallenge.resolver, mfaChallenge.factorUid, digits);
      setMfaChallenge(null);
      setMfaCode('');
      showNotification('success', 'Signed in.');
      redirectAfterAuthentication();
    } catch (err: unknown) {
      setError(authErrorMessage(err, false));
    } finally {
      setIsVerifyingMfa(false);
    }
  };

  const handleCancelMfa = () => {
    setMfaChallenge(null);
    setMfaCode('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setHasSubmitted(true);
    setIsSubmitting(true);

    // Validation
    const emailValidation = validateEmail(email);
    const passwordValidation = validatePassword(password, isSignup);

    if (!emailValidation.isValid || !passwordValidation.isValid) {
      setError('Fix the validation errors above.');
      setIsSubmitting(false);
      return;
    }

    if (isSignup && password !== confirmPassword) {
      setError('Passwords do not match');
      setIsSubmitting(false);
      return;
    }

    try {
      if (isSignup) {
        await signup(email, password);
        showNotification('success', 'Account created.');
      } else {
        await login(email, password);
        showNotification('success', 'Signed in.');
      }
      redirectAfterAuthentication();
    } catch (err: unknown) {
      if (!tryStartMfaChallenge(err)) {
        setError(authErrorMessage(err, isSignup));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsGoogleLoading(true);
    try {
      await loginWithGoogle();
      showNotification('success', 'Signed in with Google.');
      redirectAfterAuthentication();
    } catch (err: unknown) {
      if (!tryStartMfaChallenge(err)) {
        setError(authErrorMessage(err, isSignup));
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleFacebookSignIn = async () => {
    setError(null);
    setIsGithubLoading(true);
    try {
      await loginWithFacebook();
      showNotification('success', 'Signed in with Facebook.');
      redirectAfterAuthentication();
    } catch (err: unknown) {
      if (!tryStartMfaChallenge(err)) {
        setError(authErrorMessage(err, isSignup));
      }
    } finally {
      setIsGithubLoading(false);
    }
  };

  const handleAppleSignIn = async () => {
    setError(null);
    setIsAppleLoading(true);
    try {
      await loginWithApple();
      showNotification('success', 'Signed in with Apple.');
      redirectAfterAuthentication();
    } catch (err: unknown) {
      if (!tryStartMfaChallenge(err)) {
        setError(authErrorMessage(err, isSignup));
      }
    } finally {
      setIsAppleLoading(false);
    }
  };

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  // Optional: redirect if already authenticated, once the account is confirmed still signed in.
  const checkSessionAndRedirect = useCallback(async () => {
    const destination = toSafeRedirect(nextUrl) || '/dashboard';
    const endSession = async () => {
      clearLoginAutoRedirect();
      setSessionCheck('ended');
      setError(SESSION_ENDED_MESSAGE);
      await logout().catch(() => undefined);
    };
    setSessionCheck('checking');
    setError(null);
    try {
      await refreshIdToken();
    } catch (err: unknown) {
      if (isEndedSessionError(err)) {
        await endSession();
      } else {
        setSessionCheck('failed');
        setError(SESSION_CHECK_FAILED_MESSAGE);
      }
      return;
    }
    if (isRepeatLoginAutoRedirect(destination)) {
      await endSession();
      return;
    }
    recordLoginAutoRedirect(destination);
    const withHash =
      typeof window !== 'undefined' &&
      !destination.includes('#') &&
      window.location.hash.includes('import=')
        ? `${destination}${window.location.hash}`
        : destination;
    router.replace(withHash);
  }, [logout, nextUrl, refreshIdToken, router]);

  useEffect(() => {
    // Signed out (for example after an ended session): a later sign-in here runs the check again.
    if (!user) {
      hasStartedRedirect.current = false;
      return;
    }
    if (autoRedirectIfAuthenticated && !hasStartedRedirect.current) {
      hasStartedRedirect.current = true;
      void checkSessionAndRedirect();
    }
  }, [autoRedirectIfAuthenticated, checkSessionAndRedirect, user]);

  const handleModeSwitch = () => {
    setIsSignup(!isSignup);
    setError(null);
    setHasSubmitted(false);
    setTouched({
      email: false,
      password: false,
    });
    setPassword('');
    setConfirmPassword('');
    setValidation({
      email: { isValid: true, message: '' },
      password: { isValid: true, message: '' },
    });
  };

  const handleLogout = async () => {
    setSignOutFailed(false);
    try {
      await logout();
      showNotification('success', 'Signed out.');
    } catch {
      // Shown beside the Sign Out button: the toast only renders once the user is signed out.
      setSignOutFailed(true);
    }
  };

  const showEmailError = (hasSubmitted || touched.email) && !validation.email.isValid;
  const showPasswordError = (hasSubmitted || touched.password) && !validation.password.isValid;

  return {
    showEmailError,
    showPasswordError,
    initialMode,
    onSuccess,
    className,
    nextUrl,
    autoRedirectIfAuthenticated,
    showModeSwitch,
    isSignup,
    setIsSignup,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    showPassword,
    setShowPassword,
    showConfirmPassword,
    setShowConfirmPassword,
    isSubmitting,
    setIsSubmitting,
    isGoogleLoading,
    setIsGoogleLoading,
    isAppleLoading,
    setIsAppleLoading,
    isGithubLoading,
    setIsGithubLoading,
    error,
    setError,
    sessionCheck,
    setSessionCheck,
    hasSubmitted,
    setHasSubmitted,
    touched,
    setTouched,
    validation,
    setValidation,
    login,
    signup,
    user,
    logout,
    loginWithGoogle,
    loginWithFacebook,
    loading,
    loginWithApple,
    refreshIdToken,
    notification,
    showNotification,
    hideNotification,
    errorRef,
    redirectAfterAuthentication,
    handleSubmit,
    handleGoogleSignIn,
    handleFacebookSignIn,
    handleAppleSignIn,
    checkSessionAndRedirect,
    handleModeSwitch,
    handleLogout,
    signOutFailed,
    mfaChallenge,
    mfaCode,
    setMfaCode,
    isVerifyingMfa,
    handleMfaSubmit,
    handleCancelMfa,
  };
}

export type AuthFormState = ReturnType<typeof useAuthForm>;
