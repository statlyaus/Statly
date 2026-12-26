import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { AuthPage } from '~/auth/AuthPage';
import { useAuth } from '~/auth/AuthProvider';
import { authMessage } from '~/auth/messages';
import { Button } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { Notice } from '~/ui/Notice';

export default function ResetPassword() {
  const { resetPassword } = useAuth();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [result, setResult] = useState<{ sent: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (!email.trim()) return setResult({ sent: false, message: 'Enter your email.' });
    setBusy(true);
    setResult(null);
    // Never says whether an address has an account.
    const sent = {
      sent: true,
      message: 'If that address has an account, a reset link is on its way.',
    };
    try {
      await resetPassword(email);
      setResult(sent);
    } catch (error) {
      setResult(
        (error as { code?: string }).code === 'auth/user-not-found'
          ? sent
          : { sent: false, message: authMessage(error) }
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPage title="Reset your password" message="We email you a link to set a new one.">
      {result ? <Notice tone={result.sent ? 'info' : 'error'} message={result.message} /> : null}
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        inputMode="email"
        textContentType="username"
        returnKeyType="send"
        onSubmitEditing={() => void submit()}
      />
      <Button title="Email me a link" busy={busy} onPress={() => void submit()} />
    </AuthPage>
  );
}
