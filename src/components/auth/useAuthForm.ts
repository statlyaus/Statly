'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { useNotification } from '@/hooks/useNotification';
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

import { validateEmail, validatePassword } from './authFormValidation';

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

  const redirectAfterAuthentication = () => {
    const destination = toSafeRedirect(nextUrl);
    if (destination) {
      hasStartedRedirect.current = true;
      router.replace(destination);
      return;
    }

    onSuccess?.();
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
      setError('Please fix the validation errors above');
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
        showNotification('success', 'Account created successfully! Welcome to Statly!');
      } else {
        await login(email, password);
        showNotification('success', 'Welcome back! You are now signed in.');
      }
      redirectAfterAuthentication();
    } catch (err: unknown) {
      setError(authErrorMessage(err, isSignup));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsGoogleLoading(true);
    try {
      await loginWithGoogle();
      showNotification('success', 'Successfully signed in with Google!');
      redirectAfterAuthentication();
    } catch (err: unknown) {
      setError(authErrorMessage(err, isSignup));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleFacebookSignIn = async () => {
    setError(null);
    setIsGithubLoading(true);
    try {
      await loginWithFacebook();
      showNotification('success', 'Successfully signed in with Facebook!');
      redirectAfterAuthentication();
    } catch (err: unknown) {
      setError(authErrorMessage(err, isSignup));
    } finally {
      setIsGithubLoading(false);
    }
  };

  const handleAppleSignIn = async () => {
    setError(null);
    setIsAppleLoading(true);
    try {
      await loginWithApple();
      showNotification('success', 'Successfully signed in with Apple!');
      redirectAfterAuthentication();
    } catch (err: unknown) {
      setError(authErrorMessage(err, isSignup));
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
    router.replace(destination);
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
      showNotification('success', 'Successfully signed out');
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
  };
}

export type AuthFormState = ReturnType<typeof useAuthForm>;
