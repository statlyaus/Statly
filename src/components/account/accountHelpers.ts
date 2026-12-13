const PROVIDER_LABELS: Record<string, string> = {
  'apple.com': 'Apple',
  'google.com': 'Google',
  'facebook.com': 'Facebook',
  password: 'Email and password',
};

export function formatProviderName(providerId: string): string {
  return PROVIDER_LABELS[providerId] ?? providerId;
}

export function formatAccountDate(value: string | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function appleLinkErrorMessage(err: unknown): string | null {
  const code = (err as { code?: unknown } | null)?.code;
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return null;
  }
  switch (code) {
    case 'auth/credential-already-in-use':
      return 'That Apple account is already linked to another Statly account.';
    case 'auth/provider-already-linked':
      return 'Sign in with Apple is already linked to this account.';
    case 'auth/requires-recent-login':
      return 'Sign out and sign in again before linking Sign in with Apple.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Apple sign-in window. Allow pop-ups and try again.';
    case 'auth/operation-not-allowed':
      return 'Sign in with Apple is not enabled for this environment yet.';
    default:
      return 'Could not link Sign in with Apple. Try again.';
  }
}

export function totpErrorMessage(err: unknown, action: 'start' | 'enroll' | 'unenroll'): string {
  const code = (err as { code?: unknown } | null)?.code;
  switch (code) {
    case 'auth/operation-not-allowed':
    case 'auth/unsupported-first-factor':
      return 'Authenticator app two-factor sign-in is not enabled on this Firebase project yet.';
    case 'auth/unverified-email':
      return 'Verify your email address before turning on two-factor authentication.';
    case 'auth/requires-recent-login':
      return 'Sign out and sign in again before changing two-factor authentication.';
    case 'auth/invalid-verification-code':
      return 'That code did not match. Check your authenticator app and try again.';
    case 'auth/code-expired':
      return 'That code expired. Enter the current code from your authenticator app.';
    default:
      if (action === 'start') return 'Could not start authenticator setup. Try again.';
      if (action === 'enroll') return 'Could not turn on two-factor authentication. Try again.';
      return 'Could not remove the authenticator app. Try again.';
  }
}
