import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { GoogleAuthProvider, OAuthProvider, type OAuthCredential } from 'firebase/auth';
import { Platform } from 'react-native';

import { googleIosClientId, googleWebClientId } from '~/config';

export const googleAvailable =
  Platform.OS === 'ios'
    ? Boolean(googleWebClientId && googleIosClientId)
    : Platform.OS === 'android' && Boolean(googleWebClientId);

if (googleAvailable) {
  GoogleSignin.configure({
    webClientId: googleWebClientId!,
    ...(googleIosClientId ? { iosClientId: googleIosClientId } : {}),
  });
}

export async function requestGoogleCredential(): Promise<OAuthCredential | null> {
  if (Platform.OS === 'android') {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  }
  const response = await GoogleSignin.signIn();
  if (!isSuccessResponse(response)) return null;
  return GoogleAuthProvider.credential(response.data.idToken);
}

/** Google's own kit remembers the last account and would sign the next coach in as this one. */
export async function forgetGoogleAccount(): Promise<void> {
  if (googleAvailable) await GoogleSignin.signOut().catch(() => undefined);
}

export interface AppleSignIn {
  credential: OAuthCredential;
  /** Apple gives the name once, on the first sign-in only. */
  displayName: string | null;
  /** Needed to revoke Apple's grant when the account is deleted (guideline 5.1.1(v)). */
  authorizationCode: string | null;
}

export async function requestAppleSignIn(): Promise<AppleSignIn> {
  // Apple signs the hash and Firebase checks it against the raw value, so a stolen token is useless.
  const rawNonce = Crypto.randomUUID();
  const nonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const result = await AppleAuthentication.signInAsync({
    nonce,
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
  });
  if (!result.identityToken) throw new Error('Apple returned no identity token');
  return {
    credential: new OAuthProvider('apple.com').credential({
      idToken: result.identityToken,
      rawNonce,
    }),
    displayName:
      [result.fullName?.givenName, result.fullName?.familyName].filter(Boolean).join(' ') || null,
    authorizationCode: result.authorizationCode,
  };
}
