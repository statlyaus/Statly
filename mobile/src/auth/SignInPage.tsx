import { useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AuthNotice, AuthPage } from '~/auth/AuthPage';
import { useAuth } from '~/auth/AuthProvider';
import { authMessage } from '~/auth/messages';
import { ProviderButtons } from '~/auth/ProviderButtons';
import { TermsLine } from '~/auth/TermsLine';
import { auth } from '~/lib/firebase';
import { space } from '~/theme';
import { Button } from '~/ui/Button';
import { Field } from '~/ui/Field';

const ENDED = {
  refused: 'You were signed out. Sign in again to carry on.',
  deleted: 'Your Statly account is deleted.',
};

export default function SignInPage() {
  const { signIn, ended } = useAuth();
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

  if (!auth) {
    return (
      <AuthPage first title="Sign-in is not set up">
        <AuthNotice
          tone="outage"
          message="This copy of the app was built without its sign-in settings, so nobody can sign in. Your leagues are safe. Install the newest version from the store."
        />
      </AuthPage>
    );
  }

  return (
    <AuthPage
      first
      title="Sign in to Statly"
      message="Your footy fantasy leagues, scored by category."
    >
      {error ? (
        <AuthNotice tone="error" message={error} />
      ) : ended ? (
        <AuthNotice message={ENDED[ended]} />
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
        <Button
          title="Used Facebook on the website?"
          variant="plain"
          onPress={() =>
            router.push({ pathname: '/reset-password', params: { email, from: 'facebook' } })
          }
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
