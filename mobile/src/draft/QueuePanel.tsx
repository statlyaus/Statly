import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { maxContentWidth, space } from '~/theme';
import { Button } from '~/ui/Button';
import { Screen } from '~/ui/Screen';
import { Empty, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';
import { usePullToRefresh } from '~/ui/usePullToRefresh';

import { moveInQueue } from './draftModel';
import type { DraftedPlayer, DraftQueueItem } from './draftTypes';
import { IconButton } from './IconButton';
import { PlayerLine } from './PlayerLine';

interface QueuePanelProps {
  query: UseQueryResult<DraftQueueItem[]>;
  /** The queue without players someone has already drafted. */
  queue: DraftQueueItem[] | undefined;
  onReplace: (queue: DraftQueueItem[]) => void;
  onDraft: ((player: DraftedPlayer) => void) | null;
  /** Whether your team has an open spot for the player. The server refuses a pick that has none. */
  hasSpot: (player: DraftedPlayer) => boolean;
  draftingId: string | null;
  onFindPlayers: () => void;
  header: ReactElement;
}

export function QueuePanel({
  query,
  queue,
  onReplace,
  onDraft,
  hasSpot,
  draftingId,
  onFindPlayers,
  header,
}: QueuePanelProps) {
  const pull = usePullToRefresh(query.refetch);
  if (!queue) {
    return (
      <Screen onRefresh={query.refetch}>
        {header}
        <QueryView query={query}>{() => null}</QueryView>
      </Screen>
    );
  }
  return (
    <FlatList
      data={queue}
      keyExtractor={(item) => item.playerId}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.list}
      {...pull}
      ListHeaderComponent={
        <View>
          {header}
          {queue.length ? (
            <Text variant="caption" tone="secondary" style={styles.note}>
              If your clock runs out, Statly drafts the first of these who fits your team. Only you
              can see your queue.
            </Text>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <Empty
          title="Your queue is empty"
          message="If your clock runs out, Statly drafts the best-rated player who fits your team. Queue players to choose who comes first."
          action={{ title: 'Find players', onPress: onFindPlayers }}
        />
      }
      renderItem={({ item, index }) => {
        const { player } = item;
        return (
          <PlayerLine
            player={player}
            number={index + 1}
            spoken={`number ${index + 1} in your queue`}
          >
            {onDraft ? (
              <Button
                title={hasSpot(player) ? 'Draft' : 'No spot'}
                variant="outline"
                busy={draftingId === player.id}
                disabled={!hasSpot(player) || (draftingId !== null && draftingId !== player.id)}
                onPress={() => onDraft(player)}
              />
            ) : null}
            <IconButton
              icon="arrow-up"
              label={`Move ${player.name} up`}
              disabled={index === 0}
              onPress={() => onReplace(moveInQueue(queue, index, -1))}
            />
            <IconButton
              icon="arrow-down"
              label={`Move ${player.name} down`}
              disabled={index === queue.length - 1}
              onPress={() => onReplace(moveInQueue(queue, index, 1))}
            />
            <IconButton
              icon="remove-circle-outline"
              label={`Remove ${player.name} from your queue`}
              onPress={() => onReplace(queue.filter((entry) => entry !== item))}
            />
          </PlayerLine>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  note: { paddingHorizontal: space.lg, paddingVertical: space.md },
});
