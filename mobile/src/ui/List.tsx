import Ionicons from '@expo/vector-icons/Ionicons';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { colors, space, touchTarget } from '~/theme';

import { Text } from './Text';

interface SectionProps {
  title?: string;
  /** Explains the group, under it. */
  footer?: string;
  /** Sits level with the title, such as "See all". */
  action?: ReactNode;
  children: ReactNode;
}

/** A titled group: an inset rounded list on iOS, a full-width one on Android. */
export function Section({ title, footer, action, children }: SectionProps) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View>
      {title || action ? (
        <View style={styles.header}>
          {title ? (
            <Text variant="heading" style={styles.headerTitle}>
              {title}
            </Text>
          ) : null}
          {action}
        </View>
      ) : null}
      <View style={styles.group}>
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {index > 0 ? <View style={styles.rule} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? (
        <Text variant="caption" tone="secondary" style={styles.footer}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

interface RowProps {
  title: string;
  subtitle?: string;
  /** Before the title: a team symbol, club square or icon. */
  leading?: ReactNode;
  /** After the title: a value, badge or switch. */
  trailing?: ReactNode;
  value?: string;
  onPress?: () => void;
  /** Opens another page, so iOS draws its chevron. */
  opens?: boolean;
  tone?: 'default' | 'link' | 'danger';
  selected?: boolean;
  disabled?: boolean;
  /** Spoken in place of the visible words when they are abbreviated. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

export function Row({
  title,
  subtitle,
  leading,
  trailing,
  value,
  onPress,
  opens = false,
  tone = 'default',
  selected,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: RowProps) {
  const content = (
    <>
      {leading}
      <View style={styles.words}>
        <Text tone={disabled ? 'secondary' : tone}>{title}</Text>
        {subtitle ? (
          <Text variant="caption" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text tone="secondary" style={styles.value}>
          {value}
        </Text>
      ) : null}
      {trailing}
      {selected ? <Ionicons name="checkmark" size={20} color={colors.cobalt} /> : null}
      {opens && Platform.OS === 'ios' ? (
        <Ionicons name="chevron-forward" size={18} color={colors.input} />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View
        style={styles.row}
        testID={testID}
        {...(accessibilityLabel ? { accessible: true, accessibilityLabel } : {})}
      >
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, ...(selected === undefined ? {} : { selected }) }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
      style={({ pressed }) => [
        styles.row,
        pressed && Platform.OS === 'ios' && { backgroundColor: colors.stone },
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    gap: space.md,
  },
  headerTitle: { flex: 1 },
  group: {
    backgroundColor: colors.white,
    overflow: 'hidden',
    ...Platform.select({ ios: { marginHorizontal: space.lg, borderRadius: 12 }, default: {} }),
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.hairline,
    marginLeft: space.lg,
  },
  footer: { paddingHorizontal: space.lg, paddingTop: space.sm },
  row: {
    minHeight: touchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    gap: space.md,
  },
  words: { flex: 1, gap: 2 },
  value: { fontVariant: ['tabular-nums'], maxWidth: '50%', textAlign: 'right' },
});
