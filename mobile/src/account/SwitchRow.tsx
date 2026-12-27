import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { colors, space, touchTarget } from '~/theme';
import { Text } from '~/ui/Text';

interface SwitchRowProps {
  title: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

/** The whole row is one switch, for a finger and for a screen reader. */
export function SwitchRow({ title, detail, value, onChange }: SwitchRowProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={detail}
      aria-checked={value}
      onPress={() => onChange(!value)}
      android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
      style={styles.row}
    >
      <View style={styles.words}>
        <Text>{title}</Text>
        {detail ? (
          <Text variant="caption" tone="secondary">
            {detail}
          </Text>
        ) : null}
      </View>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <Switch
          value={value}
          trackColor={{ true: colors.cobalt, false: colors.input }}
          thumbColor={colors.white}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    gap: space.md,
  },
  words: { flex: 1, gap: 2 },
});
