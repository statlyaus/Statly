import { memo } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { colors, space } from '~/theme';
import { Badge } from '~/ui/Badge';
import { Button } from '~/ui/Button';
import { Text } from '~/ui/Text';

import { ClubAndPosition, spokenPlayer, StatStrip } from './PlayerFacts';
import { spokenStats, statusLine } from './playersModel';
import type { LeaguePlayerRow, StatColumn } from './playersTypes';

interface PlayerRowProps {
  player: LeaguePlayerRow;
  columns: StatColumn[];
  timeZone: string;
  /** False while adds and claims are closed. */
  canMove: boolean;
  onOpen: (playerId: string) => void;
  onAdd: (playerId: string) => void;
}

/** The player and the add button sit side by side: a screen reader cannot reach a button in a button. */
export const PlayerRow = memo(function PlayerRow({
  player,
  columns,
  timeZone,
  canMove,
  onOpen,
  onAdd,
}: PlayerRowProps) {
  const { status } = player;
  const addable = status.kind === 'free_agent' || status.kind === 'waivers';
  const verb = status.kind === 'waivers' ? 'Claim' : 'Add';
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${spokenPlayer(player)}. ${statusLine(status, timeZone)}. ${
          player.gamesPlayed ? spokenStats(columns, player.averages) : 'No matches recorded'
        }`}
        onPress={() => onOpen(player.id)}
        android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
        style={({ pressed }) => [
          styles.player,
          pressed && Platform.OS === 'ios' && { backgroundColor: colors.stone },
        ]}
      >
        <View style={styles.nameLine}>
          <Text variant="strong" style={styles.name}>
            {player.name}
          </Text>
          {status.kind === 'yours' ? <Badge label="Yours" tone="yours" /> : null}
        </View>
        <ClubAndPosition
          club={player.club}
          position={player.position}
          detail={status.kind === 'yours' ? undefined : statusLine(status, timeZone)}
        />
        {player.gamesPlayed ? <StatStrip columns={columns} averages={player.averages} /> : null}
      </Pressable>
      {addable && canMove ? (
        <Button
          title={verb}
          variant="outline"
          accessibilityLabel={`${verb} ${player.name}`}
          onPress={() => onAdd(player.id)}
          style={styles.add}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white },
  player: {
    flex: 1,
    gap: 2,
    paddingLeft: space.lg,
    paddingRight: space.md,
    paddingVertical: space.md,
  },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { flexShrink: 1 },
  add: { marginRight: space.lg },
});
