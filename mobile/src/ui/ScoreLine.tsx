import { StyleSheet, View } from 'react-native';

import type { HomeTeam } from '~/api/types';
import { colors, space } from '~/theme';

import { TeamBadge } from './TeamBadge';
import { Text } from './Text';

interface Side extends HomeTeam {
  categoryWins: number;
}

interface ScoreLineProps {
  you: Side;
  opponent: Side;
  /** "You lead by 3 categories". */
  result: string;
  started: boolean;
}

/** Two teams, the category score between them and one plain sentence. Read out as that sentence. */
export function ScoreLine({ you, opponent, result, started }: ScoreLineProps) {
  const spoken = started
    ? `${you.teamName} ${you.categoryWins}, ${opponent.teamName} ${opponent.categoryWins}. ${result}.`
    : `${you.teamName} against ${opponent.teamName}. ${result}.`;
  return (
    <View accessible accessibilityLabel={spoken} style={styles.box}>
      <View style={styles.line}>
        <Team side={you} />
        <Text variant="score" adjustsFontSizeToFit numberOfLines={1} style={styles.score}>
          {started ? `${you.categoryWins}–${opponent.categoryWins}` : 'v'}
        </Text>
        <Team side={opponent} />
      </View>
      <Text variant="strong" style={styles.result}>
        {result}
      </Text>
    </View>
  );
}

function Team({ side }: { side: Side }) {
  return (
    <View style={styles.team}>
      <TeamBadge name={side.teamName} logoUrl={side.logoUrl} framing={side.logoFraming} size={44} />
      <Text variant="caption" numberOfLines={2} style={styles.name}>
        {side.teamName}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: space.lg, gap: space.md, backgroundColor: colors.white },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  team: { flex: 1, alignItems: 'center', gap: space.xs },
  name: { textAlign: 'center' },
  score: { minWidth: 96, textAlign: 'center' },
  result: { textAlign: 'center' },
});
