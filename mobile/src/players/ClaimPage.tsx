import { useMutation, useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatLeagueTime } from '@/lib/leagueTime';

import { ApiError } from '~/api/client';
import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { plural } from '~/lib/words';
import { space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Empty, errorMessage, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';
import { fetchWaivers, submitClaim, waiverKeys } from '~/waivers/waiversApi';
import { bidError, budget, dollars, isBudgetLeague, nextPriority } from '~/waivers/waiversModel';
import type { WaiversSnapshot } from '~/waivers/waiversTypes';

import { ClubAndPosition, ClubLead, spokenPlayer } from './PlayerFacts';
import { addPlayer, fetchPlayer, playerKeys, useInvalidateLeague } from './playersApi';
import { statusLine } from './playersModel';
import type { LeaguePlayerDetail } from './playersTypes';

export default function ClaimPage() {
  const { playerId } = useLocalSearchParams<{ playerId: string }>();
  return (
    <LeagueGate>
      {(league) => (
        <LeagueClaim key={`${league.leagueId}:${playerId}`} league={league} playerId={playerId} />
      )}
    </LeagueGate>
  );
}

export function LeagueClaim({ league, playerId }: { league: HomeLeague; playerId: string }) {
  const player = useQuery({
    queryKey: playerKeys.detail(league.leagueId, playerId),
    queryFn: ({ signal }) => fetchPlayer(league.leagueId, playerId, signal),
    // Who has the player and how full your team is decide this whole form.
    refetchOnMount: 'always',
  });
  const waivers = useQuery({
    queryKey: waiverKeys.snapshot(league.leagueId),
    queryFn: ({ signal }) => fetchWaivers(league.leagueId, signal),
    refetchOnMount: 'always',
  });
  // Kept here, so the answer stays on screen after the refresh says the player is now yours.
  const [done, setDone] = useState<Done | null>(null);
  const router = useRouter();

  if (done !== null) {
    return (
      <Screen>
        <Empty {...done} action={{ title: 'Done', onPress: () => router.back() }} />
      </Screen>
    );
  }
  return (
    <QueryView query={player}>
      {(data) => (
        <QueryView query={waivers}>
          {(snapshot) => (
            <ClaimForm league={league} player={data} waivers={snapshot} onDone={setDone} />
          )}
        </QueryView>
      )}
    </QueryView>
  );
}

interface Done {
  title: string;
  message?: string;
}

interface ClaimFormProps {
  league: HomeLeague;
  player: LeaguePlayerDetail;
  waivers: WaiversSnapshot;
  onDone: (done: Done) => void;
}

function ClaimForm({ league, player, waivers, onDone }: ClaimFormProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const refreshLeague = useInvalidateLeague(league.leagueId);
  const [dropId, setDropId] = useState<string | null>(null);
  const [bid, setBid] = useState('');
  const [tried, setTried] = useState(false);

  const { status, yourRoster } = player;
  const claiming = status.kind === 'waivers';
  const [serverSaysFull, setServerSaysFull] = useState(false);
  const full = serverSaysFull || yourRoster.count >= yourRoster.capacity;
  const usesBudget = claiming && isBudgetLeague(waivers);
  const money = budget(waivers);
  const wrongBid = usesBudget && money ? bidError(bid, money) : null;
  const roster = (waivers.roster?.playerIds ?? [])
    .map((id) => waivers.playersIndex[id] ?? { id, name: 'Unknown player' })
    .sort((a, b) => a.name.localeCompare(b.name, 'en-AU'));
  const dropName = roster.find((entry) => entry.id === dropId)?.name;

  const send = useMutation({
    mutationFn: async (): Promise<Done> => {
      if (!claiming) {
        await addPlayer(league.leagueId, player.id, dropId);
        return {
          title: `${player.name} is on your team`,
          message: dropName ? `${dropName} was dropped and is on waivers.` : undefined,
        };
      }
      const claim = await submitClaim(league.leagueId, {
        teamId: waivers.roster?.id ?? '',
        playerId: player.id,
        ...(dropId ? { dropPlayerId: dropId } : {}),
        priority: nextPriority(waivers),
        ...(usesBudget ? { bidAmount: Number(bid) } : {}),
      });
      return {
        title: `Claim sent for ${player.name}`,
        message: claim.settlesAt
          ? `It is decided ${formatLeagueTime(claim.settlesAt, league.timeZone)}. See it or cancel it on your waivers page.`
          : 'See it or cancel it on your waivers page.',
      };
    },
    onSuccess: async (done) => {
      confirmHaptic();
      onDone(done);
      await refreshLeague();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'ROSTER_FULL') setServerSaysFull(true);
      // The player, your roster or your budget has moved since this form loaded, or the answer was lost
      // and this went through.
      void refreshLeague();
    },
  });

  if (player.closedReason || !waivers.roster) {
    return (
      <Screen>
        <Empty
          title={player.closedReason ? 'Adds and claims are closed' : 'No team in this league'}
          message={player.closedReason ?? 'Only coaches with a team can add players.'}
          action={{ title: 'Close', onPress: () => router.back() }}
        />
      </Screen>
    );
  }
  if (status.kind === 'yours' || status.kind === 'owned') {
    return (
      <Screen>
        <Empty
          title={`${player.name} is ${status.kind === 'yours' ? 'on your team' : 'taken'}`}
          message={status.kind === 'yours' ? undefined : `${statusLine(status, league.timeZone)}.`}
          action={{ title: 'Close', onPress: () => router.back() }}
        />
      </Screen>
    );
  }

  const needsDrop = full && dropId === null;
  function submit() {
    setTried(true);
    if (needsDrop || wrongBid || (usesBudget && !money)) return;
    send.mutate();
  }

  const lost = send.error instanceof ApiError && send.error.offline;
  const problem = lost
    ? claiming
      ? 'No answer came back, so your claim may or may not have been sent. Check your waivers page before you try again.'
      : `No answer came back, so ${player.name} may or may not have been added. Check your team before you try again.`
    : `${claiming ? 'Claim not sent' : `${player.name} was not added`}. ${errorMessage(send.error)}`;

  const typedBid = /^\d+$/.test(bid.trim()) ? Number(bid) : 0;
  return (
    <Screen
      footer={
        <View style={[styles.footer, { paddingBottom: space.lg + insets.bottom }]}>
          {send.isError ? (
            <Text tone="danger" accessibilityRole="alert">
              {problem}
            </Text>
          ) : tried && needsDrop ? (
            <Text tone="danger" accessibilityRole="alert">
              Choose a player to drop first.
            </Text>
          ) : null}
          <Button
            title={claiming ? 'Send claim' : dropName ? `Add and drop ${dropName}` : 'Add player'}
            busy={send.isPending}
            onPress={submit}
          />
        </View>
      }
    >
      <Stack.Screen options={{ title: claiming ? 'Claim player' : 'Add player' }} />
      <View style={styles.block}>
        <View accessible accessibilityLabel={spokenPlayer(player)} style={styles.who}>
          <Text variant="title">{player.name}</Text>
          <ClubAndPosition club={player.club} position={player.position} />
        </View>
        <Text tone="secondary">
          {claiming
            ? `${statusLine(status, league.timeZone)}. Your claim is decided in a waiver run, usually within two days.`
            : 'Free agent. Joins your team as soon as you add them.'}
        </Text>
      </View>

      {usesBudget && !money ? (
        <Notice
          tone="error"
          message="Your waiver budget did not load, so a bid cannot be sent. Close this and try again."
        />
      ) : null}
      {usesBudget && money ? (
        <View style={styles.block}>
          <Field
            label="Your bid"
            value={bid}
            onChangeText={setBid}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={6}
            error={tried ? wrongBid : null}
            hint={`You have ${dollars(money.left)} to bid. The lowest bid is ${dollars(money.minimumBid)}.`}
          />
          <Text variant="caption" tone="secondary">
            {typedBid > 0 && !wrongBid
              ? `If this and your other claims all win, you have ${dollars(money.left - typedBid)} left. The highest bid wins.`
              : 'The highest bid wins. You only pay if you win.'}
          </Text>
        </View>
      ) : null}
      {claiming && !isBudgetLeague(waivers) && waivers.waiverPriority ? (
        <View style={styles.block}>
          <Text>{`You are number ${waivers.waiverPriority} in the waiver order. The first team in the order that claims the player gets them.`}</Text>
        </View>
      ) : null}

      <Section
        title={full ? 'Choose who to drop' : 'Drop someone (optional)'}
        footer={
          claiming
            ? 'They stay on your team unless your claim wins.'
            : 'They go on waivers, where any team can claim them.'
        }
      >
        {[
          ...(full
            ? []
            : [
                <Row
                  key="nobody"
                  title="Nobody"
                  subtitle={`${plural(yourRoster.capacity - yourRoster.count, 'spot', 'spots')} free on your team`}
                  selected={dropId === null}
                  onPress={() => setDropId(null)}
                />,
              ]),
          ...roster.map((entry) => (
            <Row
              key={entry.id}
              title={entry.name}
              subtitle={entry.position}
              leading={<ClubLead club={entry.team} />}
              selected={dropId === entry.id}
              onPress={() => setDropId(entry.id)}
            />
          )),
        ]}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { paddingHorizontal: space.lg, gap: space.md },
  who: { gap: space.xs },
  footer: { padding: space.lg, gap: space.sm },
});
