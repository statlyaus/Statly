import { StyleSheet, View } from 'react-native';

import { clubSquare } from '@/lib/clubGuernseys';
import { getTeamAbbreviation, getTeamName } from '@/lib/teamLogos';

import { colors } from '~/theme';

import { Text } from './Text';

/** The club's two colours split on the diagonal beside its abbreviation: Statly shows no club logo. */
export function ClubTag({ club }: { club: string }) {
  const { main, second } = clubSquare(club);
  return (
    <View style={styles.tag} accessible accessibilityLabel={getTeamName(club)}>
      <View style={[styles.square, { backgroundColor: main }]}>
        <View style={[styles.half, { borderBottomColor: second }]} />
      </View>
      <Text variant="caption" tone="secondary">
        {getTeamAbbreviation(club)}
      </Text>
    </View>
  );
}

const SIZE = 13;
const styles = StyleSheet.create({
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  square: {
    width: SIZE + 2,
    height: SIZE + 2,
    borderWidth: 1,
    borderColor: colors.ink,
    overflow: 'hidden',
  },
  half: {
    borderLeftWidth: SIZE,
    borderLeftColor: 'transparent',
    borderBottomWidth: SIZE,
  },
});
