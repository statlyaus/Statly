import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Platform, Pressable, StyleSheet, type ViewStyle } from 'react-native';

import { colors, space, touchTarget } from '~/theme';

import { Text } from './Text';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'plain' | 'danger';
  /** Shows a spinner and ignores further taps. */
  busy?: boolean;
  disabled?: boolean;
  /** Spoken in place of the title, for a button repeated down a list ("Add Hugo Hatherley"). */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: ViewStyle;
  testID?: string;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  busy = false,
  disabled = false,
  accessibilityLabel = title,
  accessibilityHint,
  style,
  testID,
}: ButtonProps) {
  const inactive = disabled || busy;
  const ink = variant === 'primary' || variant === 'danger' ? colors.white : colors.cobalt;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      android_ripple={{ color: 'rgba(0,0,0,0.12)' }}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        disabled && styles.disabled,
        pressed && Platform.OS === 'ios' && styles.pressed,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <Text variant="strong" style={[styles.text, { color: disabled ? colors.secondary : ink }]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/** One short tap when something is saved or picked. Silent where the phone has haptics off. */
export function confirmHaptic(): void {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}

const styles = StyleSheet.create({
  base: {
    minHeight: touchTarget,
    borderRadius: Platform.select({ android: 24, default: 12 }),
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  primary: { backgroundColor: colors.cobalt },
  danger: { backgroundColor: colors.red },
  outline: { backgroundColor: colors.white, borderColor: colors.input },
  plain: { backgroundColor: 'transparent' },
  disabled: { backgroundColor: colors.stone, borderColor: 'transparent' },
  pressed: { opacity: 0.7 },
  text: { textAlign: 'center' },
});
