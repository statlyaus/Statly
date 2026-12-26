import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { space } from '~/theme';
import { Button } from '~/ui/Button';

import { useAuth } from './AuthProvider';
import { isCancelled, providerMessage } from './messages';
import { googleAvailable } from './providers';

/** Apple's own button on iOS, as its guidelines require, and Google where the build is set up for it. */
export function ProviderButtons({ onError }: { onError: (message: string | null) => void }) {
  const { signInWithApple, signInWithGoogle } = useAuth();
  const router = useRouter();
  const { fontScale } = useWindowDimensions();
  const [appleReady, setAppleReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    AppleAuthentication.isAvailableAsync().then(setAppleReady, () => undefined);
  }, []);

  const run = async (provider: 'Apple' | 'Google') => {
    const signIn = provider === 'Apple' ? signInWithApple : signInWithGoogle;
    if (busy) return;
    setBusy(true);
    onError(null);
    try {
      if ((await signIn()) === 'needs-code') router.push('/code');
    } catch (error) {
      if (!isCancelled(error)) onError(providerMessage(error, provider));
    } finally {
      setBusy(false);
    }
  };

  if (!appleReady && !googleAvailable) return null;
  return (
    <View style={styles.buttons}>
      {appleReady ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={12}
          // Never smaller than the Google button under it, which grows with the text size.
          style={{ height: Math.min(Math.max(48, 40 * fontScale), 64) }}
          onPress={() => void run('Apple')}
        />
      ) : null}
      {googleAvailable ? (
        <Button
          title="Continue with Google"
          variant="outline"
          disabled={busy}
          onPress={() => void run('Google')}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ buttons: { gap: space.md } });
