import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthPage } from '~/auth/AuthPage';
import { useAuth } from '~/auth/AuthProvider';
import { authMessage } from '~/auth/messages';
import { ProviderButtons } from '~/auth/ProviderButtons';
import { TermsLine } from '~/auth/TermsLine';
import { space } from '~/theme';
import { Button } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { Notice } from '~/ui/Notice';

const MIN_PASSWORD = 8;

export default function SignUp() {
  const { signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (!email.trim()) return setError('Enter your email.');
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    setBusy(true);
    setError(null);
    try {
      await signUp(email, password);
    } catch (caught) {
      setError(authMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPage title="Create an account" message="Free. You only need an email address.">
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.form}>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          inputMode="email"
          textContentType="username"
        />
        <Field
          label="Password"
          hint={`At least ${MIN_PASSWORD} characters.`}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        <Button title="Create account" busy={busy} onPress={() => void submit()} />
      </View>
      <ProviderButtons onError={setError} />
      <TermsLine />
    </AuthPage>
  );
}

const styles = StyleSheet.create({ form: { gap: space.lg } });
