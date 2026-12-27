import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LEAGUE_CONSTRAINTS } from '@/types/leagues';

import { ApiError } from '~/api/client';
import { useAuth } from '~/auth/AuthProvider';
import { space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage } from '~/ui/States';
import { Text } from '~/ui/Text';

import { normalizeInviteCode } from './inviteCode';
import { fetchInvite, joinLeague } from './leagueApi';
import { useOpenLeague } from './useOpenLeague';

/** Opened from an invite link or typed by hand. */
export default function JoinLeaguePage() {
  const params = useLocalSearchParams<{ code?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const open = useOpenLeague();
  const [code, setCode] = useState(() => normalizeInviteCode(params.code ?? ''));
  const [teamName, setTeamName] = useState('');
  const [slotId, setSlotId] = useState<string | null>(null);
  const codeReady = code.length === LEAGUE_CONSTRAINTS.code.length;
  const trimmed = teamName.trim();
  const nameReady = trimmed.length === 0 || trimmed.length >= LEAGUE_CONSTRAINTS.teamName.minLength;

  // Joining works without this, so a failed read only leaves the teams out.
  const invite = useQuery({
    queryKey: ['invite', code],
    queryFn: ({ signal }) => fetchInvite(code, signal),
    enabled: codeReady,
  });
  const openTeams = invite.data?.slots.filter((slot) => slot.status === 'UNCLAIMED') ?? [];
  // A dead code is worth knowing before anyone makes an account for it.
  const inviteProblem =
    invite.error instanceof ApiError && invite.error.status === 404 ? invite.error.message : null;
  const picked = openTeams.find((slot) => slot.id === slotId);
  const pick = (slot: (typeof openTeams)[number]) => {
    setSlotId(slot === picked ? null : slot.id);
    setTeamName(slot === picked ? '' : slot.teamName);
  };

  const join = useMutation({
    mutationFn: () => joinLeague(code, trimmed || undefined, picked?.id),
    // Someone else may have just taken the team, so show what is left and let go of its name.
    onError: async () => {
      const { data } = await invite.refetch();
      if (
        slotId &&
        data &&
        !data.slots.some((slot) => slot.id === slotId && slot.status === 'UNCLAIMED')
      ) {
        setSlotId(null);
        setTeamName('');
      }
    },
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
          {inviteProblem ? <Notice tone="outage" message={inviteProblem} /> : null}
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
        {invite.data ? (
          <Text tone="secondary">
            {`${invite.data.leagueName} has ${invite.data.memberCount} of ${invite.data.maxTeams} teams.`}
          </Text>
        ) : inviteProblem && !join.isError ? (
          <Notice tone="outage" message={inviteProblem} />
        ) : null}
      </View>
      {openTeams.length ? (
        <Section
          title="Which team is yours?"
          footer="Your commissioner brought these over from another site. Leave them alone if none is yours."
        >
          {openTeams.map((slot) => (
            <Row
              key={slot.id}
              title={slot.teamName}
              subtitle={slot.placeholderCoach ? `Coach: ${slot.placeholderCoach}` : undefined}
              selected={slot === picked}
              onPress={() => pick(slot)}
            />
          ))}
        </Section>
      ) : null}
      <View style={styles.form}>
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
