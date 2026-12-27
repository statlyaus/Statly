import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, touchTarget } from '~/theme';

interface HeaderButtonProps {
  icon: ComponentProps<typeof Ionicons>['name'];
  /** Spoken name: the icon has no words beside it. */
  label: string;
  onPress: () => void;
  /** A sun dot for something waiting. The label must say it too. */
  dot?: boolean;
}

export function HeaderButton({ icon, label, onPress, dot = false }: HeaderButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: 'rgba(0,0,0,0.12)', borderless: true, radius: 22 }}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={24} color={colors.cobalt} />
      {dot ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  dot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.sun,
    borderWidth: 1,
    borderColor: colors.ink,
  },
});
