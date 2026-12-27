import { StyleSheet, View } from 'react-native';

import { colors, space } from '~/theme';

import { Text } from './Text';

const TONES = {
  info: { backgroundColor: colors.tint, borderColor: colors.tint },
  deadline: { backgroundColor: colors.sun, borderColor: colors.sun },
  outage: { backgroundColor: colors.stone, borderColor: colors.stone },
  error: { backgroundColor: colors.white, borderColor: colors.red },
} as const;

/** A message about the page, read out by the screen reader when it appears. */
export function Notice({ tone = 'info', message }: { tone?: keyof typeof TONES; message: string }) {
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.box, TONES[tone]]}
    >
      <Text>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginHorizontal: space.lg, padding: space.md, borderRadius: 10, borderWidth: 1 },
});
