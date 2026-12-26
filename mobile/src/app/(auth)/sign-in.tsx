import { useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AuthPage } from '~/auth/AuthPage';
import { useAuth } from '~/auth/AuthProvider';
import { authMessage } from '~/auth/messages';
import { ProviderButtons } from '~/auth/ProviderButtons';
import { TermsLine } from '~/auth/TermsLine';
import { space } from '~/theme';
import { Button } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { Notice } from '~/ui/Notice';

export default function SignIn() {
  const { signIn, sessionEnded } = useAuth();
  const router = useRouter();
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if ((await signIn(email, password)) === 'needs-code') router.push('/code');
    } catch (caught) {
      setError(authMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPage
      first
      title="Sign in to Statly"
      message="Your AFL fantasy leagues, scored by category."
    >
      {error ? (
        <Notice tone="error" message={error} />
      ) : sessionEnded ? (
        <Notice message="You were signed out. Sign in again to carry on." />
      ) : null}
      <View style={styles.form}>
        <Field
          label="Email"
          testID="email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          inputMode="email"
          textContentType="username"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <Field
          label="Password"
          testID="password"
          inputRef={passwordRef}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        <Button title="Sign in" testID="sign-in" busy={busy} onPress={() => void submit()} />
        <Button
          title="Reset your password"
          variant="plain"
          onPress={() => router.push({ pathname: '/reset-password', params: { email } })}
        />
      </View>
      <ProviderButtons onError={setError} />
      <Button
        title="Create an account"
        variant="outline"
        onPress={() => router.push('/sign-up')}
        testID="create-account"
      />
      <TermsLine />
    </AuthPage>
  );
}

const styles = StyleSheet.create({ form: { gap: space.lg } });
