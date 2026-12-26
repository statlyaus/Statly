import { useMutation, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { sendEmailVerification, updateProfile, type User } from 'firebase/auth';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { PUBLIC_CONTACT_EMAIL } from '@/lib/publicContact';

import { useAuth } from '~/auth/AuthProvider';
import { links } from '~/config';
import { useLeague } from '~/league/LeagueProvider';
import { openContact } from '~/lib/contact';
import { space } from '~/theme';
import { Badge } from '~/ui/Badge';
import { confirm } from '~/ui/confirm';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Text } from '~/ui/Text';

import { saveDisplayName, saveTeamName } from './accountApi';
import { NameForm } from './NameForm';
import { useProfile } from './useProfile';

export default function AccountPage() {
  const { user } = useAuth();
  return user ? <Account user={user} /> : null;
}

function Account({ user }: { user: User }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { league } = useLeague();
  const { signOut, resetPassword } = useAuth();
  const profile = useProfile(user);
  const { displayName, email, emailVerified, hasPassword, methods, twoStep } = profile.data;
  const [leaving, setLeaving] = useState(false);
  const verify = useMutation({ mutationFn: () => sendEmailVerification(user) });
  const newPassword = useMutation({ mutationFn: () => resetPassword(email ?? '') });

  const openPage = (url: string) => () => void WebBrowser.openBrowserAsync(url);
  const leave = async () => {
    const sure = await confirm({
      title: 'Sign out of Statly?',
      message: 'Notifications stop on this device until you sign in again.',
      action: 'Sign out',
      destructive: true,
    });
    if (!sure) return;
    setLeaving(true);
    await signOut().finally(() => setLeaving(false));
  };

  return (
    <Screen onRefresh={() => void profile.refetch()} refreshing={profile.isRefetching}>
      <NameForm
        label="Your name"
        hint="Shown beside your team, and in any tipping comps you are in."
        saved={displayName}
        action="Save name"
        onSave={async (name) => {
          const saved = await saveDisplayName(name);
          await updateProfile(user, { displayName: saved.displayName }).catch(() => undefined);
          queryClient.setQueryData<typeof profile.data>(
            ['account', 'profile', user.uid],
            (current) => current && { ...current, displayName: saved.displayName }
          );
        }}
      />
      {league ? (
        <NameForm
          key={league.leagueId}
          label={`Team name in ${league.leagueName}`}
          hint="Change your team symbol on the website."
          saved={league.teamName}
          action="Save team name"
          onSave={async (name) => {
            await saveTeamName(league.leagueId, name);
            // The name is on nearly every page.
            await queryClient.invalidateQueries();
          }}
        />
      ) : null}

      <Section title="Settings">
        <Row
          title="Notification settings"
          opens
          onPress={() => router.push('/account/notifications')}
        />
        <Row title="Blocked coaches" opens onPress={() => router.push('/account/blocked')} />
      </Section>

      {verify.isSuccess && !emailVerified ? (
        <Notice message={`Email sent to ${email}. Open the link in it, then come back here.`} />
      ) : verify.isError ? (
        <Notice tone="error" message="Email not sent. Wait a few minutes and try again." />
      ) : null}
      {newPassword.isSuccess ? (
        <Notice message={`Email sent to ${email} with a link to set a new password.`} />
      ) : newPassword.isError ? (
        <Notice
          tone="error"
          message="Email not sent. Your password has not changed. Wait a few minutes and try again."
        />
      ) : null}
      <Section title="Sign-in" footer="Two-step sign-in is managed on the Statly website.">
        <Row
          title={email ?? 'No email address'}
          subtitle={methods ? `Signs in with ${methods}` : undefined}
          trailing={
            email ? (
              <Badge
                label={emailVerified ? 'Verified' : 'Not verified'}
                tone={emailVerified ? 'info' : 'neutral'}
              />
            ) : null
          }
        />
        {email && !emailVerified ? (
          <Row
            title="Send the verification email again"
            subtitle="League emails go only to a verified address"
            tone="link"
            disabled={verify.isPending}
            onPress={() => verify.mutate()}
          />
        ) : null}
        {hasPassword && email ? (
          <Row
            title="Change your password"
            subtitle="We email you a link"
            tone="link"
            disabled={newPassword.isPending}
            onPress={() => newPassword.mutate()}
          />
        ) : null}
        <Row
          title="Two-step sign-in"
          value={twoStep ? 'On' : 'Off'}
          tone="link"
          accessibilityHint="Opens the Statly website"
          onPress={openPage(links.account)}
        />
      </Section>

      <Section title="Help and legal">
        <Row title="How Statly works" tone="link" onPress={openPage(links.help)} />
        <Row
          title="Contact us"
          subtitle={PUBLIC_CONTACT_EMAIL}
          tone="link"
          onPress={() => void openContact('Help')}
        />
        <Row title="Privacy policy" tone="link" onPress={openPage(links.privacy)} />
        <Row title="Terms of use" tone="link" onPress={openPage(links.terms)} />
      </Section>

      <Section>
        <Row
          title={leaving ? 'Signing out' : 'Sign out'}
          testID="sign-out"
          tone="link"
          disabled={leaving}
          onPress={() => void leave()}
        />
        <Row title="Delete account" tone="danger" onPress={() => router.push('/account/delete')} />
      </Section>

      <Text variant="caption" tone="secondary" style={styles.version}>
        Statly Fantasy {Constants.expoConfig?.version}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  version: { textAlign: 'center', paddingBottom: space.lg },
});
