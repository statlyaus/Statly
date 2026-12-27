import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet } from 'react-native';

import { colors, touchTarget } from '~/theme';

/** Opens the same choices as a long press, for anyone who would not find or cannot do one. */
export function MoreButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: 'rgba(0,0,0,0.12)', borderless: true, radius: 20 }}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Ionicons name="ellipsis-horizontal" size={18} color={colors.secondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The slim bubble beside it is shorter than a finger, so the target reaches past the row.
  button: {
    width: touchTarget,
    height: touchTarget,
    marginVertical: -4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
