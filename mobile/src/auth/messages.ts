const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/wrong-password': 'That email and password do not match.',
  'auth/user-not-found': 'That email and password do not match.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/weak-password': 'Use at least 8 characters.',
  'auth/user-disabled': 'This account has been turned off. Contact us for help.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes, then try again.',
  'auth/network-request-failed': 'Statly could not be reached. Check your connection.',
  'auth/invalid-verification-code': 'That code is not right. Try the newest one in your app.',
  'auth/account-exists-with-different-credential':
    'That email already signs in another way. Use the way you signed up.',
};

export function authMessage(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return (
    (typeof code === 'string' ? MESSAGES[code] : undefined) ?? 'Sign-in did not work. Try again.'
  );
}

/** The person closed Apple's or Google's sheet. That is a choice, not an error to report. */
export function isCancelled(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'ERR_REQUEST_CANCELED' || code === 'SIGN_IN_CANCELLED';
}
