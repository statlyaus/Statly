import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { colors, maxDenseFontScale, space, touchTarget } from '~/theme';
import { ClubTag } from '~/ui/ClubTag';
import { Text } from '~/ui/Text';

export interface PlayerLineProps {
  /** Null draws an empty spot. */
  name: string | null;
  club?: string | null;
  position?: string | null;
  /** A short code ahead of the name, such as the lineup spot. */
  code?: string;
  /** Opponent and start time, or where the player is now. */
  detail?: string | null;
  /** Season averages or this round's numbers. */
  stats?: { shown: string; spoken: string } | null;
  /** An injury, a bye or anything else worth a look. */
  warning?: string | null;
  /** Why the player cannot move: "Locked, Sat 1:45 pm AEDT". */
  locked?: string | null;
  /** The code spelled out for the screen reader. */
  spokenCode?: string;
  opens?: boolean;
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityHint?: string;
  testID?: string;
}

export function spokenPlayer(props: PlayerLineProps): string {
  const { spokenCode, name, club, position, detail, warning, locked, stats } = props;
  return [spokenCode, name ?? 'Empty', club, position, detail, warning, locked, stats?.spoken]
    .filter(Boolean)
    .join('. ');
}

/** One player in a list: name, club, position and what matters this round. */
export function PlayerLine(props: PlayerLineProps) {
  const { name, club, position, code, detail, stats, warning, locked, trailing } = props;
  const content = (
    <>
      {code ? (
        <Text
          variant="label"
          tone="secondary"
          maxFontSizeMultiplier={maxDenseFontScale}
          style={styles.code}
        >
          {code}
        </Text>
      ) : null}
      <View style={styles.words}>
        {name ? (
          <Text variant="strong">{name}</Text>
        ) : (
          <Text tone={props.onPress ? 'link' : 'secondary'}>
            {props.onPress ? 'Choose a player' : 'Empty'}
          </Text>
        )}
        {club || position ? (
          <View style={styles.meta}>
            {club ? <ClubTag club={club} /> : null}
            {position ? (
              <Text variant="caption" tone="secondary">
                {position}
              </Text>
            ) : null}
          </View>
        ) : null}
        {detail ? (
          <Text variant="caption" tone="secondary">
            {detail}
          </Text>
        ) : null}
        {stats ? (
          <Text variant="caption" style={styles.stats}>
            {stats.shown}
          </Text>
        ) : null}
        {warning ? (
          <View style={styles.flag}>
            <Ionicons name="alert-circle" size={15} color={colors.redText} />
            <Text variant="caption" tone="danger" style={styles.flagText}>
              {warning}
            </Text>
          </View>
        ) : null}
        {locked ? (
          <View style={styles.flag}>
            <Ionicons name="lock-closed" size={14} color={colors.ink} />
            <Text variant="caption" style={styles.flagText}>
              {locked}
            </Text>
          </View>
        ) : null}
      </View>
      {trailing}
      {props.opens && Platform.OS === 'ios' ? (
        <Ionicons name="chevron-forward" size={18} color={colors.input} />
      ) : null}
    </>
  );
  const label = spokenPlayer(props);
  if (!props.onPress) {
    return (
      <View style={styles.row} accessible accessibilityLabel={label} testID={props.testID}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={props.accessibilityHint}
      onPress={props.onPress}
      testID={props.testID}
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
  row: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: touchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    gap: space.md,
  },
  code: { minWidth: 34 },
  words: { flex: 1, gap: 2 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm },
  stats: { fontVariant: ['tabular-nums'] },
  flag: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  flagText: { flexShrink: 1 },
});
