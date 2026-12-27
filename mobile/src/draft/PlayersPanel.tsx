import { useState, type ReactElement } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { UseQueryResult } from '@tanstack/react-query';

import { FANTASY_CATEGORIES } from '@/types/fantasyCategories';

import { colors, maxContentWidth, maxDenseFontScale, space, touchTarget } from '~/theme';
import { Button } from '~/ui/Button';
import { Row, Section } from '~/ui/List';
import { Screen } from '~/ui/Screen';
import { Empty, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';
import { usePullToRefresh } from '~/ui/usePullToRefresh';

import { sortValue, visiblePlayers, type PlayerSort } from './draftModel';
import type { DraftedPlayer, DraftPlayersAnswer, DraftQueueItem } from './draftTypes';
import { IconButton } from './IconButton';
import { PlayerLine } from './PlayerLine';

interface PlayersPanelProps {
  pool: UseQueryResult<DraftPlayersAnswer>;
  taken: ReadonlySet<string>;
  search: string;
  /** Undefined until your queue has loaded, or when you have no pick in this draft. */
  queue: DraftQueueItem[] | undefined;
  onQueue: (player: DraftedPlayer) => void;
  onUnqueue: (playerId: string) => void;
  /** Set while it is your pick. */
  onDraft: ((player: DraftedPlayer) => void) | null;
  /** Whether your team has an open spot for the player. The server refuses a pick that has none. */
  hasSpot: (player: DraftedPlayer) => boolean;
  draftingId: string | null;
  header: ReactElement;
}

const POSITIONS = ['DEF', 'MID', 'RUC', 'FWD'];

export function PlayersPanel(props: PlayersPanelProps) {
  const { pool, header } = props;
  if (pool.data) return <PlayerList {...props} data={pool.data} />;
  return (
    <Screen onRefresh={pool.refetch}>
      {header}
      <QueryView query={pool}>{() => null}</QueryView>
    </Screen>
  );
}

function PlayerList({
  pool,
  data,
  taken,
  search,
  queue,
  onQueue,
  onUnqueue,
  onDraft,
  hasSpot,
  draftingId,
  header,
}: PlayersPanelProps & { data: DraftPlayersAnswer }) {
  const [position, setPosition] = useState<string | null>(null);
  const [sort, setSort] = useState<PlayerSort>('rating');
  const [sorting, setSorting] = useState(false);
  const pull = usePullToRefresh(pool.refetch);
  const players = visiblePlayers(data, { taken, search, position, sort });
  const queued = new Set(queue?.map((item) => item.playerId));

  return (
    <>
      <FlatList
        data={players}
        keyExtractor={(player) => player.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        {...pull}
        ListHeaderComponent={
          <View>
            {header}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              <Chip label="All" selected={!position} onPress={() => setPosition(null)} />
              {POSITIONS.map((entry) => (
                <Chip
                  key={entry}
                  label={entry}
                  selected={position === entry}
                  onPress={() => setPosition(entry)}
                />
              ))}
            </ScrollView>
            <Button
              title={`Sort: ${sortName(sort)}`}
              variant="plain"
              onPress={() => setSorting(true)}
              style={styles.sort}
            />
          </View>
        }
        ListEmptyComponent={
          data.players.length ? (
            <Empty
              title="No players match"
              message={
                search
                  ? `Nobody left matches “${search.trim()}”. Check the spelling or clear the search.`
                  : 'Every player in this position has been drafted.'
              }
            />
          ) : (
            <Empty
              title="No players to draft"
              message="Statly has no players loaded for this draft."
              action={{ title: 'Try again', onPress: () => void pool.refetch() }}
            />
          )
        }
        renderItem={({ item: player }) => {
          const shown = sort === 'name' ? 'rating' : sort;
          const number = sortValue(player, shown);
          const value = shown === 'rating' ? (number?.toFixed(1) ?? null) : number;
          const isQueued = queued.has(player.id);
          return (
            <PlayerLine
              player={player}
              spoken={
                value === null ? `no ${data.statSeason} games` : `${sortName(shown)} ${value}`
              }
            >
              <Text
                accessible={false}
                maxFontSizeMultiplier={maxDenseFontScale}
                style={styles.value}
              >
                {value ?? '–'}
              </Text>
              {onDraft ? (
                <Button
                  title={hasSpot(player) ? 'Draft' : 'No spot'}
                  variant="outline"
                  busy={draftingId === player.id}
                  disabled={!hasSpot(player) || (draftingId !== null && draftingId !== player.id)}
                  onPress={() => onDraft(player)}
                  testID={`draft-${player.id}`}
                />
              ) : null}
              {queue ? (
                <IconButton
                  icon={isQueued ? 'checkmark-circle' : 'add-circle-outline'}
                  label={
                    isQueued
                      ? `Remove ${player.name} from your queue`
                      : `Add ${player.name} to your queue`
                  }
                  onPress={() => (isQueued ? onUnqueue(player.id) : onQueue(player))}
                />
              ) : null}
            </PlayerLine>
          );
        }}
      />
      <Modal
        visible={sorting}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSorting(false)}
      >
        <Screen>
          <Section
            title="Sort players by"
            footer={`Categories are ${data.statSeason} averages a game. The Statly rating weighs all of your league’s categories.`}
          >
            {(['rating', 'name', ...data.selectedCategories] as PlayerSort[]).map((entry) => (
              <Row
                key={entry}
                title={sortName(entry)}
                selected={sort === entry}
                onPress={() => {
                  setSort(entry);
                  setSorting(false);
                }}
              />
            ))}
          </Section>
          <Button title="Close" variant="plain" onPress={() => setSorting(false)} />
        </Screen>
      </Modal>
    </>
  );
}

function sortName(sort: PlayerSort): string {
  if (sort === 'rating') return 'Statly rating';
  return sort === 'name' ? 'Name' : FANTASY_CATEGORIES[sort].label;
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === 'All' ? 'All positions' : label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text variant="strong" style={{ color: selected ? colors.white : colors.ink }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md },
  chip: {
    minHeight: touchTarget,
    minWidth: touchTarget,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.input,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  sort: { alignSelf: 'flex-start' },
  value: { minWidth: 40, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
