export interface AuthFormProps {
  initialMode?: 'login' | 'signup';
  onSuccess?: () => void;
  className?: string;
  // Optional URL to redirect to after successful auth
  nextUrl?: string;
  // When true, redirect immediately if a user session already exists
  autoRedirectIfAuthenticated?: boolean;
  // When false, hides the mode switch CTA to avoid duplication with external CTAs
  showModeSwitch?: boolean;
}

export const AUTH_ERROR_MESSAGES: Record<string, string | null> = {
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/user-not-found': 'Email or password is incorrect.',
  'auth/invalid-email': 'Email or password is incorrect.',
  'auth/too-many-requests': 'Too many attempts. Try again later or reset your password.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups and try again.',
  'auth/email-already-in-use': 'An account already exists for this email. Sign in instead.',
  'auth/weak-password': 'That password is too weak. Choose a longer one.',
  'auth/operation-not-allowed': 'This sign-in method is not available. Try another one.',
  'auth/account-exists-with-different-credential':
    'An account already exists for this email with a different sign-in method. Use that method instead.',
  'auth/invalid-verification-code':
    'That code did not match. Check your authenticator app and try again.',
  'auth/code-expired': 'That code expired. Enter the current code from your authenticator app.',
  'auth/multi-factor-auth-required': 'Enter the 6-digit code from your authenticator app.',
  'auth/popup-closed-by-user': null,
  'auth/cancelled-popup-request': null,
};

// Firebase signed in, but this browser cannot carry the session to Statly's server (see
// src/lib/authServiceWorker.ts). Retrying will not help unless the cause is a slow start.
export const UNSUPPORTED_BROWSER_MESSAGE =
  "This browser can't keep you signed in to Statly. Open Statly in Safari, Chrome or Firefox, outside private browsing.";
export const TRANSPORT_START_FAILED_MESSAGE =
  "Statly couldn't finish signing you in on this browser. Reload the page and try again. If it keeps happening, open Statly in Safari, Chrome or Firefox, outside private browsing.";

// Firebase errors carry a code; never show their raw message. Our own errors (no code) are already plain.
export const authErrorMessage = (err: unknown, isSignup: boolean): string | null => {
  const fallback = isSignup
    ? 'Could not create your account. Try again.'
    : 'Sign-in failed. Try again.';
  if ((err as { name?: unknown } | null)?.name === 'AuthServiceWorkerError') {
    const code = (err as { code?: unknown }).code;
    return code === 'unsupported' || code === 'insecure-context'
      ? UNSUPPORTED_BROWSER_MESSAGE
      : TRANSPORT_START_FAILED_MESSAGE;
  }
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === 'string') {
    return code in AUTH_ERROR_MESSAGES ? AUTH_ERROR_MESSAGES[code] : fallback;
  }
  return err instanceof Error ? err.message : fallback;
};

// /login reached with a signed-in browser means the server rejected the credential. The cached ID
// token can outlive a revoked or disabled account by up to an hour, so it is refreshed before any
// redirect: an ended-session refresh failure (`isEndedSessionError`) means the account itself is
// signed out.
export const SESSION_ENDED_MESSAGE = 'Your session ended. Sign in again.';
export const SESSION_CHECK_FAILED_MESSAGE =
  'Session could not be checked. Check your connection and try again.';
export interface FormValidation {
  email: {
    isValid: boolean;
    message: string;
  };
  password: {
    isValid: boolean;
    message: string;
  };
}
