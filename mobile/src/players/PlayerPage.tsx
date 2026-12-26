import { useMutation, useQuery } from '@tanstack/react-query';
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatLeagueTime } from '@/lib/leagueTime';

import type { HomeLeague } from '~/api/types';
import { useAuth } from '~/auth/AuthProvider';
import { LeagueGate } from '~/league/LeagueGate';
import { plural } from '~/lib/words';
import { colors, maxDenseFontScale, space } from '~/theme';
import { Badge } from '~/ui/Badge';
import { Button, confirmHaptic } from '~/ui/Button';
import { ClubTag } from '~/ui/ClubTag';
import { confirm } from '~/ui/confirm';
import { Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';

import { ClubAndPosition, spokenPlayer } from './PlayerFacts';
import {
  dropPlayer,
  fetchPlayer,
  fetchPlayerMatches,
  playerKeys,
  useInvalidateLeague,
} from './playersApi';
import { formatMatchStat, formatStat, matchStat, playerMove, statName } from './playersModel';
import type { LeaguePlayerDetail, PlayerMatch, StatColumn } from './playersTypes';

const FIRST_MATCHES = 5;
const SEASONS_SHOWN = 3;

export default function PlayerPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LeagueGate>
      {(league) => <LeaguePlayer key={`${league.leagueId}:${id}`} league={league} playerId={id} />}
    </LeagueGate>
  );
}

function LeaguePlayer({ league, playerId }: { league: HomeLeague; playerId: string }) {
  const focused = useIsFocused();
  const player = useQuery({
    queryKey: playerKeys.detail(league.leagueId, playerId),
    queryFn: ({ signal }) => fetchPlayer(league.leagueId, playerId, signal),
    subscribed: focused,
  });
  const matches = useQuery({
    queryKey: playerKeys.matches(league.leagueId, playerId),
    queryFn: ({ signal }) => fetchPlayerMatches(playerId, signal),
    subscribed: focused,
  });
  const refresh = () => {
    void player.refetch();
    void matches.refetch();
  };

  return (
    <Screen onRefresh={refresh} refreshing={player.isRefetching || matches.isRefetching}>
      <QueryView query={player}>
        {(data) => (
          <>
            <Stack.Screen options={{ title: data.name }} />
            <Heading player={data} league={league} />
            <Averages player={data} />
            <QueryView query={matches}>
              {(list) => <Matches matches={list} columns={data.columns} league={league} />}
            </QueryView>
          </>
        )}
      </QueryView>
    </Screen>
  );
}

function Heading({ player, league }: { player: LeaguePlayerDetail; league: HomeLeague }) {
  const router = useRouter();
  const { user } = useAuth();
  const refreshLeague = useInvalidateLeague(league.leagueId);
  const move = playerMove(player, league.timeZone);
  const drop = useMutation({
    mutationFn: (userId: string) => dropPlayer(league.leagueId, userId, player.id),
    onSuccess: () => {
      confirmHaptic();
      return refreshLeague();
    },
  });

  async function askToDrop() {
    if (!user) return;
    const agreed = await confirm({
      title: `Drop ${player.name}?`,
      message:
        'They leave your team straight away and go on waivers, where any team can claim them.',
      action: 'Drop player',
      destructive: true,
    });
    if (agreed) drop.mutate(user.uid);
  }

  const openClaim = () =>
    router.push({ pathname: '/claim/[playerId]', params: { playerId: player.id } });
  const { status } = player;

  return (
    <View style={styles.heading}>
      <View accessible accessibilityLabel={spokenPlayer(player)} style={styles.who}>
        <Text variant="title">{player.name}</Text>
        <ClubAndPosition club={player.club} position={player.position} />
      </View>
      {status.kind === 'yours' ? (
        <View style={styles.badge}>
          <Badge label="On your team" tone="yours" />
        </View>
      ) : null}
      {status.kind === 'yours' && move.kind ? null : <Text tone="secondary">{move.note}</Text>}
      {move.kind === 'add' ? <Button title="Add player" onPress={openClaim} /> : null}
      {move.kind === 'claim' ? <Button title="Claim player" onPress={openClaim} /> : null}
      {move.kind === 'trade' && status.kind === 'owned' ? (
        <Button
          title="Offer a trade"
          onPress={() =>
            router.push({
              pathname: '/trades/new',
              params: { memberId: status.memberId, playerId: player.id },
            })
          }
        />
      ) : null}
      {move.kind === 'drop' ? (
        <Button
          title="Drop player"
          variant="outline"
          busy={drop.isPending}
          onPress={() => void askToDrop()}
        />
      ) : null}
      {drop.isSuccess && status.kind !== 'yours' ? (
        <Text tone="success" accessibilityLiveRegion="polite">
          {`${player.name} was dropped from your team.`}
        </Text>
      ) : null}
      {drop.isError ? (
        <View style={styles.bleed}>
          <Notice
            tone="error"
            message={`${player.name} was not dropped. ${errorMessage(drop.error)}`}
          />
        </View>
      ) : null}
    </View>
  );
}

function Averages({ player }: { player: LeaguePlayerDetail }) {
  const seasons = player.seasons.slice(0, SEASONS_SHOWN);
  if (seasons.length === 0) {
    return (
      <Section title="Season averages">
        <Text tone="secondary" style={styles.cellRow}>
          No seasons recorded yet.
        </Text>
      </Section>
    );
  }
  return (
    <Section title="Season averages" footer="Per game, in the categories your league scores.">
      <View
        accessible
        accessibilityLabel={seasons
          .map((entry) => `${entry.season}: ${plural(entry.gamesPlayed, 'match', 'matches')}`)
          .join('. ')}
        style={[styles.cellRow, styles.line]}
      >
        <Text variant="label" tone="secondary" style={styles.category}>
          Matches
        </Text>
        {seasons.map((entry) => (
          <View key={entry.season} style={styles.cell}>
            <Text
              variant="label"
              tone="secondary"
              maxFontSizeMultiplier={maxDenseFontScale}
              style={styles.number}
            >
              {String(entry.season)}
            </Text>
            <Text variant="caption" maxFontSizeMultiplier={maxDenseFontScale} style={styles.number}>
              {String(entry.gamesPlayed)}
            </Text>
          </View>
        ))}
      </View>
      {player.columns.map((column) => (
        <View
          key={column.key}
          accessible
          accessibilityLabel={`${statName(column)}. ${seasons
            .map((entry) => {
              const value = entry.averages[column.key];
              return `${entry.season}: ${typeof value === 'number' ? formatStat(value, column) : 'not recorded'}`;
            })
            .join('. ')}`}
          style={[styles.cellRow, styles.line]}
        >
          <Text style={styles.category}>{statName(column)}</Text>
          {seasons.map((entry, index) => (
            <Text
              key={entry.season}
              variant={index === 0 ? 'strong' : 'body'}
              tone={index === 0 ? 'default' : 'secondary'}
              maxFontSizeMultiplier={maxDenseFontScale}
              style={[styles.cell, styles.number]}
            >
              {formatStat(entry.averages[column.key], column)}
            </Text>
          ))}
        </View>
      ))}
    </Section>
  );
}

function Matches({
  matches,
  columns,
  league,
}: {
  matches: PlayerMatch[];
  columns: StatColumn[];
  league: HomeLeague;
}) {
  const [all, setAll] = useState(false);
  if (matches.length === 0) {
    return (
      <Section title="Recent matches">
        <Text tone="secondary" style={styles.cellRow}>
          No matches recorded yet. They show here after each round.
        </Text>
      </Section>
    );
  }
  const shown = all ? matches : matches.slice(0, FIRST_MATCHES);
  return (
    <View style={styles.matches}>
      <Section title="Recent matches">
        {shown.map((match) => (
          <Match
            key={`${match.season}:${match.round}:${match.opponent}`}
            match={match}
            columns={columns}
            timeZone={league.timeZone}
          />
        ))}
      </Section>
      {matches.length > shown.length ? (
        <Button
          title={`Show all ${matches.length} matches`}
          variant="plain"
          onPress={() => setAll(true)}
        />
      ) : null}
    </View>
  );
}

function Match({
  match,
  columns,
  timeZone,
}: {
  match: PlayerMatch;
  columns: StatColumn[];
  timeZone: string;
}) {
  const when = match.matchDate ? formatLeagueTime(match.matchDate, timeZone) : `${match.season}`;
  const line = [when, match.venue].filter(Boolean).join(', ');
  return (
    <View
      accessible
      accessibilityLabel={`Round ${match.round}, ${match.season} against ${match.opponent}. ${line}. ${columns
        .map((column) =>
          matchStat(match, column.key) === null
            ? `${statName(column)} not recorded`
            : `${statName(column)} ${formatMatchStat(match, column)}`
        )
        .join(', ')}`}
      style={[styles.cellRow, styles.match]}
    >
      <View style={styles.matchName}>
        <Text variant="strong">{`Round ${match.round}, ${match.season} v`}</Text>
        <ClubTag club={match.opponent} />
      </View>
      <Text variant="caption" tone="secondary">
        {line}
      </Text>
      <View style={styles.matchStats}>
        {columns.map((column) => (
          <View key={column.key} style={styles.matchStat}>
            <Text variant="label" tone="secondary" maxFontSizeMultiplier={maxDenseFontScale}>
              {column.shortLabel}
            </Text>
            <Text variant="strong" maxFontSizeMultiplier={maxDenseFontScale} style={styles.tabular}>
              {formatMatchStat(match, column)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { paddingHorizontal: space.lg, gap: space.md },
  badge: { flexDirection: 'row' },
  who: { gap: space.xs },
  bleed: { marginHorizontal: -space.lg },
  matches: { gap: space.sm },
  cellRow: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.white,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  category: { flex: 1 },
  cell: { minWidth: 56, alignItems: 'flex-end' },
  number: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  tabular: { fontVariant: ['tabular-nums'] },
  match: { gap: space.xs },
  matchName: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  matchStats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs },
  matchStat: { minWidth: 32 },
});
