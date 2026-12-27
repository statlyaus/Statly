import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { colors, space, touchTarget } from '~/theme';
import { Row, Section } from '~/ui/List';
import { Sheet } from '~/ui/Sheet';
import { Text } from '~/ui/Text';

export interface Choice {
  value: string;
  label: string;
}

interface ChoiceButtonProps {
  /** What is being chosen, such as "Position". */
  title: string;
  choices: Choice[];
  value: string;
  onChange: (value: string) => void;
  /** Set apart from its starting choice, so a filter in use is seen and spoken. */
  active?: boolean;
}

/** A button that shows the current choice and opens the others. */
export function ChoiceButton({
  title,
  choices,
  value,
  onChange,
  active = false,
}: ChoiceButtonProps) {
  const [open, setOpen] = useState(false);
  const label = choices.find((choice) => choice.value === value)?.label ?? '';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${label}`}
        accessibilityHint="Opens the choices"
        onPress={() => setOpen(true)}
        android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
        style={({ pressed }) => [styles.button, active && styles.active, pressed && styles.pressed]}
      >
        <Text variant="caption" style={active ? styles.activeText : undefined}>
          {label}
        </Text>
        <Ionicons name="chevron-down" size={14} color={active ? colors.tintText : colors.ink} />
      </Pressable>
      {open ? (
        <Sheet title={title} onClose={() => setOpen(false)}>
          <Section>
            {choices.map((choice) => (
              <Row
                key={choice.value}
                title={choice.label}
                selected={choice.value === value}
                onPress={() => {
                  onChange(choice.value);
                  setOpen(false);
                }}
              />
            ))}
          </Section>
        </Sheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.input,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  active: { backgroundColor: colors.tint, borderColor: colors.tintText },
  activeText: { color: colors.tintText, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
