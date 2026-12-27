import { Redirect } from 'expo-router';
import { useState } from 'react';

import { AuthPage } from '~/auth/AuthPage';
import { useAuth } from '~/auth/AuthProvider';
import { authMessage } from '~/auth/messages';
import { openContact } from '~/lib/contact';
import { Button } from '~/ui/Button';
import { Field } from '~/ui/Field';

const LENGTH = 6;

/** The second step for coaches who turned on two-step sign-in. */
export default function CodePage() {
  const { submitCode, codeWaiting } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (value: string) => {
    if (busy) return;
    if (value.length !== LENGTH) return setError(`Enter all ${LENGTH} digits.`);
    setBusy(true);
    setError(null);
    try {
      await submitCode(value);
    } catch (caught) {
      setCode('');
      setError(authMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  // The app was closed in between: the password step has to be done again.
  if (!codeWaiting) return <Redirect href="/sign-in" />;

  return (
    <AuthPage
      title="Enter your code"
      message="Open your authenticator app and copy the code for Statly."
    >
      <Field
        label="6-digit code"
        value={code}
        error={error}
        autoFocus
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        inputMode="numeric"
        maxLength={LENGTH}
        onChangeText={(value) => {
          const digits = value.replace(/\D/g, '');
          setCode(digits);
          if (digits.length === LENGTH) void submit(digits);
        }}
      />
      <Button title="Sign in" busy={busy} onPress={() => void submit(code)} />
      <Button
        title="Lost your authenticator app? Contact us"
        variant="plain"
        onPress={() => void openContact('Two-step sign-in help')}
      />
    </AuthPage>
  );
}
