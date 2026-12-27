const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/wrong-password': 'That email and password do not match.',
  'auth/user-not-found': 'That email and password do not match.',
  'auth/invalid-email': 'Enter an email address, such as coach@example.com.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/weak-password': 'Use at least 8 characters.',
  'auth/password-does-not-meet-requirements':
    'Use at least 8 characters, with upper and lower case letters.',
  'auth/user-disabled': 'This account has been turned off. Contact us for help.',
  'auth/too-many-requests':
    'Too many attempts. Wait a few minutes and try again, or reset your password.',
  'auth/network-request-failed':
    'Statly could not be reached. Check your connection and try again.',
  'auth/invalid-verification-code': 'That code did not match. Try the newest one in your app.',
  'auth/code-expired': 'That code has expired. Try the newest one in your app.',
  'auth/invalid-multi-factor-session': 'That took too long. Go back and sign in again.',
  'auth/missing-multi-factor-session': 'That took too long. Go back and sign in again.',
  'auth/account-exists-with-different-credential':
    'That email already signs in another way. Use the way you signed up, or reset your password.',
  PLAY_SERVICES_NOT_AVAILABLE:
    'Google sign-in needs Google Play services. Sign in with your email instead.',
};

function codeOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : '';
}

export function authMessage(error: unknown): string {
  return MESSAGES[codeOf(error)] ?? 'Sign-in did not work. Try again.';
}

/** Apple and Google use the code that means a wrong password when they refuse their own token. */
export function providerMessage(error: unknown, provider: 'Apple' | 'Google'): string {
  return codeOf(error) !== 'auth/invalid-credential' && codeOf(error) in MESSAGES
    ? authMessage(error)
    : `${provider} sign-in did not work. Try again, or use your email.`;
}

/** The person closed Apple's or Google's sheet. That is a choice, not an error to report. */
export function isCancelled(error: unknown): boolean {
  return ['ERR_REQUEST_CANCELED', 'SIGN_IN_CANCELLED'].includes(codeOf(error));
}
