import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { plural } from '~/lib/words';
import { usePullToRefresh } from '~/matchup/usePullToRefresh';
import { PlayerLine } from '~/team/PlayerLine';
import { space } from '~/theme';
import { Button } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage, QueryView } from '~/ui/States';
import { TeamBadge } from '~/ui/TeamBadge';

import { useDropPlayer, useTeamRoster } from './ladderApi';
import { groupByPosition } from './ladderModel';
import type { TeamRosterAnswer } from './ladderTypes';

export default function TeamRosterPage() {
  const { memberId } = useLocalSearchParams<{ memberId: string }>();
  return (
    <LeagueGate>
      {(league) => (
        <TeamRoster key={`${league.leagueId}:${memberId}`} league={league} memberId={memberId} />
      )}
    </LeagueGate>
  );
}

function TeamRoster({ league, memberId }: { league: HomeLeague; memberId: string }) {
  const roster = useTeamRoster(league.leagueId, memberId);
  const pull = usePullToRefresh(roster.refetch);
  const drop = useDropPlayer(league.leagueId);
  const insets = useSafeAreaInsets();
  return (
    <>
      <Stack.Screen options={{ title: roster.data?.teamName ?? 'Team' }} />
      <Screen
        {...pull}
        footer={
          // Pinned, because the player dropped can be far down the list.
          drop.isError || drop.isSuccess ? (
            <View style={[styles.outcome, { paddingBottom: insets.bottom + space.md }]}>
              {drop.isError ? (
                <Notice
                  tone="error"
                  message={`${drop.variables.name} was not dropped. ${errorMessage(drop.error)}`}
                />
              ) : (
                <Notice message={`${drop.variables.name} dropped. They are on waivers now.`} />
              )}
            </View>
          ) : null
        }
      >
        <QueryView query={roster}>{(team) => <Roster team={team} drop={drop} />}</QueryView>
      </Screen>
    </>
  );
}

function Roster({
  team,
  drop,
}: {
  team: TeamRosterAnswer;
  drop: ReturnType<typeof useDropPlayer>;
}) {
  const router = useRouter();
  const { memberId, isYours, players } = team;

  const ask = async (player: TeamRosterAnswer['players'][number]) => {
    const agreed = await confirm({
      title: `Drop ${player.name}?`,
      message:
        'They leave your squad and lineup now and go on waivers, where another team can claim them. Any trade offer with them in it is called off. You cannot undo this.',
      action: 'Drop player',
      destructive: true,
    });
    if (agreed) drop.mutate({ playerId: player.id, name: player.name });
  };

  return (
    <>
      <Section>
        <Row
          title={team.teamName}
          subtitle={`${plural(players.length, 'player', 'players')}${isYours ? '. Your team' : ''}`}
          leading={
            <TeamBadge
              name={team.teamName}
              logoUrl={team.teamLogoUrl}
              framing={team.teamLogoFraming}
            />
          }
        />
      </Section>

      <View style={styles.actions}>
        {isYours ? (
          <Button title="Set your lineup" onPress={() => router.push('/team')} />
        ) : (
          <>
            <Button
              title="Offer a trade"
              onPress={() => router.push({ pathname: '/trades/new', params: { memberId } })}
            />
            <Button
              title="Send a message"
              variant="outline"
              onPress={() => router.push({ pathname: '/chat/new', params: { memberId } })}
            />
          </>
        )}
      </View>

      {players.length === 0 ? (
        <Section>
          <Row
            title="No players yet"
            subtitle="Squads fill up through the draft, waivers and trades."
          />
        </Section>
      ) : null}
      {groupByPosition(players).map((group) => (
        <Section key={group.title} title={group.title}>
          {group.players.map((player) => {
            const line = (
              <PlayerLine
                key={player.id}
                name={player.name}
                club={player.club}
                position={player.position}
                opens={!isYours}
                accessibilityHint="Opens their page"
                onPress={() => router.push({ pathname: '/player/[id]', params: { id: player.id } })}
              />
            );
            if (!isYours) return line;
            return (
              <View key={player.id} style={styles.own}>
                {line}
                <Button
                  title="Drop"
                  variant="plain"
                  accessibilityLabel={`Drop ${player.name}`}
                  busy={drop.isPending && drop.variables.playerId === player.id}
                  disabled={drop.isPending}
                  onPress={() => void ask(player)}
                />
              </View>
            );
          })}
        </Section>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { paddingHorizontal: space.lg, gap: space.md },
  outcome: { paddingTop: space.md },
  own: { flexDirection: 'row', alignItems: 'center' },
});
