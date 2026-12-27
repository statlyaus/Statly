import { StyleSheet, View } from 'react-native';

import { getTeamName } from '@/lib/teamLogos';

import { space } from '~/theme';
import { ClubTag } from '~/ui/ClubTag';
import { Text } from '~/ui/Text';

import { formatStat, statName } from './playersModel';
import type { StatAverages, StatColumn } from './playersTypes';

/** "Hugo Hatherley, Collingwood, DEF", for a screen reader. */
export function spokenPlayer(player: { name: string; club: string; position: string }): string {
  return [player.name, getTeamName(player.club), player.position].filter(Boolean).join(', ');
}

/** Club square, club and position under a player's name, then anything else worth a word. */
export function ClubAndPosition({
  club,
  position,
  detail,
}: {
  club: string;
  position: string;
  detail?: string;
}) {
  return (
    <View style={styles.line}>
      {club ? <ClubTag club={club} /> : null}
      <Text variant="caption" tone="secondary">
        {position}
      </Text>
      {detail ? (
        <Text variant="caption" tone="secondary">
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

/** The club ahead of a name in a list, wide enough for the names to line up. */
export function ClubLead({ club }: { club: string | undefined }) {
  return <View style={styles.lead}>{club ? <ClubTag club={club} /> : null}</View>;
}

/** A few averages on one line, wrapping when the text is large. */
export function StatStrip({
  columns,
  averages,
}: {
  columns: readonly StatColumn[];
  averages: StatAverages;
}) {
  return (
    <View style={styles.line}>
      {columns.map((column) => (
        <Text
          key={column.key}
          variant="caption"
          accessibilityLabel={`${statName(column)} ${formatStat(averages[column.key], column)}`}
        >
          <Text variant="caption" tone="secondary">
            {column.shortLabel}{' '}
          </Text>
          <Text variant="caption" style={styles.number}>
            {formatStat(averages[column.key], column)}
          </Text>
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.md,
    rowGap: 2,
  },
  lead: { minWidth: 56 },
  number: { fontWeight: '600', fontVariant: ['tabular-nums'] },
});
