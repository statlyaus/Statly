import type { User } from 'firebase/auth';
import { Platform } from 'react-native';

import { isCancelled } from '~/auth/messages';
import { requestAppleSignIn } from '~/auth/providers';
import { firebaseConfig } from '~/config';
import { reportError } from '~/lib/crashReports';

const TIMEOUT_MS = 15_000;

/** Whether deleting this account should also end its access to the coach's Apple Account. */
export const signsInWithApple = (user: User): boolean =>
  user.providerData.some(({ providerId }) => providerId === 'apple.com');

/** Only Apple's own devices can ask Apple for the code this needs. */
export const canRevokeApple = Platform.OS === 'ios';

/**
 * Ends Statly's access to the coach's Apple Account, which Apple requires of a deleted account
 * (guideline 5.1.1(v)). Apple's sheet gives a fresh code and Firebase, which holds the Apple key,
 * hands it back to Apple. The Firebase web kit can only send an access token, so this sends what
 * Firebase's iOS kit does. Resolves false when the coach closed Apple's sheet; any other failure is
 * reported and must not stop them from deleting the account.
 */
export async function revokeAppleGrant(user: User): Promise<boolean> {
  const timeout = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { authorizationCode } = await requestAppleSignIn();
    if (!authorizationCode) throw new Error('Apple returned no authorization code');
    const idToken = await user.getIdToken();
    timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: 'apple.com',
          tokenType: '3',
          token: authorizationCode,
          idToken,
        }),
        signal: timeout.signal,
      }
    );
    if (!response.ok) throw new Error(`Apple grant was not revoked: ${response.status}`);
    return true;
  } catch (error) {
    if (isCancelled(error)) return false;
    reportError(error);
    return true;
  } finally {
    clearTimeout(timer);
  }
}
