import { StyleSheet, View } from 'react-native';

import { colors } from '~/theme';

import { Text } from './Text';

const TONES = {
  neutral: [colors.stone, colors.ink],
  info: [colors.tint, colors.tintText],
  /** Yours, or now. */
  yours: [colors.sun, colors.ink],
  live: [colors.redText, colors.white],
  solid: [colors.ink, colors.white],
} as const;

/** Always a word or a letter, never colour alone. */
export function Badge({ label, tone = 'neutral' }: { label: string; tone?: keyof typeof TONES }) {
  const [backgroundColor, color] = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor }]}>
      <Text variant="label" style={{ color }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'center' },
});
