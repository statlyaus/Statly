import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { Stack, useIsFocused, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { plural } from '~/lib/words';
import { colors, maxContentWidth, space } from '~/theme';
import { Button } from '~/ui/Button';
import { Notice } from '~/ui/Notice';
import { Empty, errorMessage, Loading } from '~/ui/States';
import { Text } from '~/ui/Text';
import { usePullToRefresh } from '~/ui/usePullToRefresh';

import { ChoiceButton } from './ChoiceButton';
import { PlayerRow } from './PlayerRow';
import { fetchPlayers, playerKeys, type PlayerFilters } from './playersApi';
import {
  AVAILABILITY,
  positionName,
  rowColumns,
  sortName,
  type AvailabilityFilter,
} from './playersModel';

const EVERY_POSITION = 'all';
const SEARCH_PAUSE_MS = 300;

export default function PlayersPage() {
  // Held above the league, so the words in the header's search box still apply after a change of league.
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), SEARCH_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  return (
    <>
      <Stack.Screen
        options={{
          // iOS 26 left the large title blank above this list and its search box.
          headerLargeTitle: false,
          headerSearchBarOptions: {
            placeholder: 'Player or club',
            autoCapitalize: 'none',
            hideWhenScrolling: false,
            onChangeText: (event) => setTyped(event.nativeEvent.text),
            onCancelButtonPress: () => setTyped(''),
            onClose: () => setTyped(''),
          },
        }}
      />
      <LeagueGate>
        {(league) => <LeaguePlayers key={league.leagueId} league={league} search={search} />}
      </LeagueGate>
    </>
  );
}

export function LeaguePlayers({ league, search }: { league: HomeLeague; search: string }) {
  const router = useRouter();
  const focused = useIsFocused();
  const [position, setPosition] = useState(EVERY_POSITION);
  const [availability, setAvailability] = useState<AvailabilityFilter>('all');
  const [sort, setSort] = useState('value');

  const filters: PlayerFilters = {
    search,
    position: position === EVERY_POSITION ? null : position,
    availability,
    sort,
  };
  const query = useInfiniteQuery({
    queryKey: playerKeys.list(league.leagueId, filters),
    queryFn: ({ pageParam, signal }) => fetchPlayers(league.leagueId, filters, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset,
    placeholderData: keepPreviousData,
    subscribed: focused,
  });
  const pull = usePullToRefresh(query.refetch);

  const latest = query.data?.pages.at(-1);
  // Someone moving between two page loads can put a player on both.
  const players = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((page) => page.players.map((row) => [row.id, row]))
    ).values(),
  ];
  const columns = latest?.columns;
  const shownColumns = rowColumns(columns ?? [], sort);

  const openPlayer = (id: string) => router.push({ pathname: '/player/[id]', params: { id } });
  const addPlayer = (playerId: string) =>
    router.push({ pathname: '/claim/[playerId]', params: { playerId } });

  const filtered = search !== '' || position !== EVERY_POSITION || availability !== 'all';
  const header = (
    <View style={styles.header}>
      {latest?.closedReason ? <Notice message={latest.closedReason} /> : null}
      {query.isError && latest && !query.isFetchNextPageError ? (
        <Notice tone="outage" message={`Not up to date. ${errorMessage(query.error)}`} />
      ) : null}
      <View style={styles.filters}>
        <ChoiceButton
          title="Availability"
          choices={Object.entries(AVAILABILITY).map(([value, label]) => ({ value, label }))}
          value={availability}
          active={availability !== 'all'}
          onChange={(value) => setAvailability(value as AvailabilityFilter)}
        />
        <ChoiceButton
          title="Position"
          choices={[
            { value: EVERY_POSITION, label: 'All positions' },
            ...(latest?.positions ?? []).map((value) => ({ value, label: positionName(value) })),
          ]}
          value={position}
          active={position !== EVERY_POSITION}
          onChange={setPosition}
        />
        <ChoiceButton
          title="Sort by"
          choices={['value', ...(columns ?? []).map((column) => column.key), 'name'].map(
            (value) => ({ value, label: sortName(value, columns ?? []) })
          )}
          value={sort}
          active={sort !== 'value'}
          onChange={setSort}
        />
      </View>
      {latest ? (
        <Text
          variant="caption"
          tone="secondary"
          accessibilityLiveRegion="polite"
          style={styles.count}
        >
          {query.isPlaceholderData
            ? 'Loading players'
            : `${plural(latest.total, 'player', 'players')}${
                latest.season ? `. Averages per game, ${latest.season} season.` : ''
              }`}
        </Text>
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={players}
      keyExtractor={(player) => player.id}
      renderItem={({ item }) => (
        <PlayerRow
          player={item}
          columns={shownColumns}
          timeZone={league.timeZone}
          canMove={!latest?.closedReason}
          onOpen={openPlayer}
          onAdd={addPlayer}
        />
      )}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={header}
      ListEmptyComponent={
        latest ? (
          <Empty
            title="No players match"
            message={
              filtered ? 'Nobody fits that search and those filters.' : 'No players are loaded yet.'
            }
            action={
              position !== EVERY_POSITION || availability !== 'all'
                ? {
                    title: 'Clear filters',
                    onPress: () => {
                      setPosition(EVERY_POSITION);
                      setAvailability('all');
                    },
                  }
                : undefined
            }
          />
        ) : query.isError ? (
          <Empty
            title="Could not load players"
            message={errorMessage(query.error)}
            action={{ title: 'Try again', onPress: () => void query.refetch() }}
          />
        ) : (
          <Loading label="Loading players" />
        )
      }
      ListFooterComponent={
        query.isFetchNextPageError ? (
          <View style={styles.footer}>
            <Text tone="secondary">{errorMessage(query.error)}</Text>
            <Button
              title="Load more players"
              variant="outline"
              onPress={() => void query.fetchNextPage()}
            />
          </View>
        ) : query.isFetchingNextPage ? (
          <ActivityIndicator color={colors.cobalt} style={styles.footer} />
        ) : undefined
      }
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetching && !query.isFetchNextPageError) {
          void query.fetchNextPage();
        }
      }}
      onEndReachedThreshold={1}
      refreshControl={
        <RefreshControl {...pull} tintColor={colors.cobalt} colors={[colors.cobalt]} />
      }
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={styles.list}
      contentContainerStyle={styles.content}
    />
  );
}

function Separator() {
  return <View style={styles.rule} />;
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.page },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    paddingBottom: space.xl,
  },
  header: { gap: space.md, paddingVertical: space.md },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  count: { paddingHorizontal: space.lg },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.hairline,
    marginLeft: space.lg,
  },
  footer: { padding: space.lg, gap: space.md, alignItems: 'center' },
});
