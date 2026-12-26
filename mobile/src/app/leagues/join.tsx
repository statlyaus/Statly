import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LEAGUE_CONSTRAINTS } from '@/types/leagues';

import { api, ApiError } from '~/api/client';
import { useAuth } from '~/auth/AuthProvider';
import { normalizeInviteCode } from '~/league/inviteCode';
import { useLeague } from '~/league/LeagueProvider';
import { space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage } from '~/ui/States';
import { Text } from '~/ui/Text';

/** Opened from an invite link or typed by hand. */
export default function JoinLeague() {
  const params = useLocalSearchParams<{ code?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { home, selectLeague } = useLeague();
  const [code, setCode] = useState(() => normalizeInviteCode(params.code ?? ''));
  const [teamName, setTeamName] = useState('');
  const codeReady = code.length === LEAGUE_CONSTRAINTS.code.length;
  const trimmed = teamName.trim();
  const nameReady = trimmed.length === 0 || trimmed.length >= LEAGUE_CONSTRAINTS.teamName.minLength;

  const open = async (leagueId: string) => {
    selectLeague(leagueId);
    await home.refetch();
    router.dismissTo('/home');
  };

  const join = useMutation({
    mutationFn: () =>
      api<{ league: { id: string; name: string } }>('/api/leagues/join', {
        method: 'POST',
        body: { code, teamName: trimmed || undefined },
      }),
    onSuccess: async ({ league }) => {
      confirmHaptic();
      await open(league.id);
    },
  });
  const alreadyIn =
    join.error instanceof ApiError && join.error.code === 'already-member'
      ? (join.error.body.leagueId as string | undefined)
      : undefined;

  if (!user) {
    return (
      <Screen>
        <View style={styles.form}>
          <Text variant="heading">You have an invite</Text>
          <Text tone="secondary">
            Sign in or create an account and you come straight back here to join
            {code ? ` with code ${code}` : ''}.
          </Text>
          <Button title="Sign in to join" onPress={() => router.push('/sign-in')} />
          <Button
            title="Create an account"
            variant="outline"
            onPress={() => router.push('/sign-up')}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.form}>
        {join.isError ? <Notice tone="error" message={errorMessage(join.error)} /> : null}
        {alreadyIn ? (
          <Button title="Open your league" onPress={() => void open(alreadyIn)} />
        ) : null}
        <Field
          label="Invite code"
          hint="8 letters and numbers. You can paste the whole invite link."
          testID="invite-code"
          value={code}
          onChangeText={(value) => setCode(normalizeInviteCode(value))}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
        />
        <Field
          label="Team name"
          hint="Leave it empty and pick one later."
          value={teamName}
          onChangeText={setTeamName}
          maxLength={LEAGUE_CONSTRAINTS.teamName.maxLength}
          error={
            nameReady ? null : `Use at least ${LEAGUE_CONSTRAINTS.teamName.minLength} characters.`
          }
        />
        <Button
          title="Join league"
          testID="join-league"
          busy={join.isPending}
          disabled={!codeReady || !nameReady}
          onPress={() => join.mutate()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { paddingHorizontal: space.lg, gap: space.lg } });
