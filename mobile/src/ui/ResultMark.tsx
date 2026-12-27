import { StyleSheet, View } from 'react-native';

import { colors } from '~/theme';

import { Text } from './Text';

export type CategoryResult = 'won' | 'lost' | 'drawn' | 'pending';

const MARKS = {
  won: { letter: 'W', label: 'won', back: colors.cobalt, front: colors.white },
  lost: { letter: 'L', label: 'lost', back: colors.stone, front: colors.ink },
  drawn: { letter: 'D', label: 'drawn', back: colors.white, front: colors.ink },
  pending: { letter: '–', label: 'not started', back: colors.white, front: colors.secondary },
} as const;

export const resultWord = (result: CategoryResult): string => MARKS[result].label;

/** One category's result. Always its letter as well as its colour. */
export function ResultMark({ result }: { result: CategoryResult }) {
  const mark = MARKS[result];
  return (
    <View
      style={[styles.mark, { backgroundColor: mark.back }]}
      accessible
      accessibilityLabel={mark.label}
    >
      <Text variant="label" maxFontSizeMultiplier={1.3} style={{ color: mark.front }}>
        {mark.letter}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    minWidth: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
