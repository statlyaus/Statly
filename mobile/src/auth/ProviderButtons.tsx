import * as AppleAuthentication from 'expo-apple-authentication';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { space } from '~/theme';
import { Button } from '~/ui/Button';

import { useAuth } from './AuthProvider';
import { authMessage, isCancelled } from './messages';
import { googleAvailable } from './providers';

/** Apple's own button on iOS, as its guidelines require, and Google where the build is set up for it. */
export function ProviderButtons({ onError }: { onError: (message: string | null) => void }) {
  const { signInWithApple, signInWithGoogle } = useAuth();
  const router = useRouter();
  const [appleReady, setAppleReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'ios') void AppleAuthentication.isAvailableAsync().then(setAppleReady);
  }, []);

  const run = async (signIn: typeof signInWithApple) => {
    if (busy) return;
    setBusy(true);
    onError(null);
    try {
      if ((await signIn()) === 'needs-code') router.push('/code');
    } catch (error) {
      if (!isCancelled(error)) onError(authMessage(error));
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
          style={styles.apple}
          onPress={() => void run(signInWithApple)}
        />
      ) : null}
      {googleAvailable ? (
        <Button
          title="Continue with Google"
          variant="outline"
          disabled={busy}
          onPress={() => void run(signInWithGoogle)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ buttons: { gap: space.md }, apple: { height: 48 } });
