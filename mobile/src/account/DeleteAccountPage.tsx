import { useMutation } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '~/auth/AuthProvider';
import { links } from '~/config';
import { space } from '~/theme';
import { Button } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage } from '~/ui/States';
import { Text } from '~/ui/Text';

import { deleteAccount } from './accountApi';
import { canRevokeApple, revokeAppleGrant, signsInWithApple } from './appleGrant';

const WORD = 'DELETE';

export default function DeleteAccountPage() {
  const { user, leaveDeletedAccount } = useAuth();
  const [typed, setTyped] = useState('');
  /** Set once Apple has been asked, so a refusal from Statly does not ask again. */
  const appleDone = useRef(false);

  const remove = useMutation({
    mutationFn: async ({ askApple }: { askApple: boolean }) => {
      if (askApple && user && !appleDone.current) {
        if (!(await revokeAppleGrant(user))) return 'apple-closed';
        appleDone.current = true;
      }
      await deleteAccount();
      await leaveDeletedAccount();
      return 'deleted';
    },
  });

  if (!user) return null;
  const apple = signsInWithApple(user);
  const ready = typed.trim().toUpperCase() === WORD;

  return (
    <Screen>
      <Section title="Deleted for good">
        <Row title="Your sign-in, email address and name" />
        <Row title="Your place in every league you are in now" />
        <Row title="Your tips, Gauntlet picks and tipping comps" />
        <Row title="Your settings, blocked coaches and notifications" />
      </Section>

      <Section
        title="Kept"
        footer="Other coaches need these for their own league records. Your name and team symbol come off them."
      >
        <Row
          title="Past drafts, matchups and trades"
          subtitle="Your team shows as “Deleted team”"
        />
        <Row
          title="Chat messages and posts you sent"
          subtitle="Shown under “Deleted team”. Delete any you do not want kept before you go."
        />
        <Row
          title="Leagues and comps you run"
          subtitle="They pass to a co-commissioner, or to whoever joined next"
        />
      </Section>

      <Section>
        <Row
          title="Read how Statly deletes data"
          tone="link"
          onPress={() => void WebBrowser.openBrowserAsync(links.dataDeletion)}
        />
      </Section>

      {remove.isError ? (
        <Notice tone="error" message={errorMessage(remove.error)} />
      ) : remove.data === 'apple-closed' ? (
        <Notice message="Your account is not deleted. Apple’s sheet was closed before you confirmed." />
      ) : null}

      <View style={styles.form}>
        <Text>
          This cannot be undone. You cannot delete your account while one of your drafts is under
          way.
        </Text>
        {apple ? (
          <Text tone="secondary">
            {canRevokeApple
              ? 'Apple asks you to confirm it is you, so Statly’s access to your Apple Account ends too.'
              : 'You also sign in with Apple. Remove Statly under Sign in with Apple in your Apple Account settings to end its access there.'}
          </Text>
        ) : null}
        <Field
          label={`Type ${WORD} to confirm`}
          testID="confirm-delete"
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect={false}
        />
        <Button
          title="Delete account"
          testID="delete-account"
          variant="danger"
          busy={remove.isPending}
          disabled={!ready}
          onPress={() => remove.mutate({ askApple: apple && canRevokeApple })}
        />
        {remove.data === 'apple-closed' ? (
          <Button
            title="Delete without Apple"
            variant="plain"
            disabled={!ready}
            onPress={() => remove.mutate({ askApple: false })}
          />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { paddingHorizontal: space.lg, gap: space.lg } });
