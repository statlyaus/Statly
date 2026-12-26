import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, space, touchTarget } from '~/theme';
import { Row, Section } from '~/ui/List';
import { Sheet } from '~/ui/Sheet';
import { Text } from '~/ui/Text';

export interface RoundOption {
  round: number;
  /** "Open", "Locked", "Final". */
  state?: string;
}

interface RoundSwitcherProps {
  rounds: readonly RoundOption[];
  round: number;
  onChange: (round: number) => void;
}

/** Back one round, forward one round, or any round from the list. */
export function RoundSwitcher({ rounds, round, onChange }: RoundSwitcherProps) {
  const [open, setOpen] = useState(false);
  const index = rounds.findIndex((option) => option.round === round);
  const state = rounds[index]?.state;
  if (index < 0) return null;
  return (
    <View style={styles.bar}>
      <Arrow
        label="Previous round"
        icon="chevron-back"
        disabled={index === 0}
        onPress={() => onChange(rounds[index - 1].round)}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Round ${round}${state ? `, ${state}` : ''}`}
        accessibilityHint="Lists every round"
        onPress={() => setOpen(true)}
        android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
        style={({ pressed }) => [styles.current, pressed && styles.pressed]}
      >
        <Text variant="strong">Round {round}</Text>
        {state ? <Text tone="secondary">{state}</Text> : null}
        <Ionicons name="chevron-down" size={16} color={colors.cobalt} />
      </Pressable>
      <Arrow
        label="Next round"
        icon="chevron-forward"
        disabled={index === rounds.length - 1}
        onPress={() => onChange(rounds[index + 1].round)}
      />
      {open ? (
        <Sheet title="Choose a round" onClose={() => setOpen(false)}>
          <Section>
            {rounds.map((option) => (
              <Row
                key={option.round}
                title={`Round ${option.round}`}
                value={option.state}
                selected={option.round === round}
                onPress={() => {
                  setOpen(false);
                  if (option.round !== round) onChange(option.round);
                }}
              />
            ))}
          </Section>
        </Sheet>
      ) : null}
    </View>
  );
}

function Arrow({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: 'chevron-back' | 'chevron-forward';
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: 'rgba(0,0,0,0.12)', borderless: true, radius: 22 }}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={24} color={disabled ? colors.hairline : colors.cobalt} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.sm,
  },
  current: {
    flexShrink: 1,
    minHeight: touchTarget,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'center',
    columnGap: space.sm,
    paddingHorizontal: space.md,
  },
  arrow: {
    minWidth: touchTarget,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
