import type { ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';

import { getTeamName } from '@/lib/teamLogos';

import { colors, maxDenseFontScale, space, touchTarget } from '~/theme';
import { ClubTag } from '~/ui/ClubTag';
import { Text } from '~/ui/Text';

import type { DraftedPlayer } from './draftTypes';

interface PlayerLineProps {
  player: DraftedPlayer;
  /** Before the name: a pick number or a place in the queue. */
  number?: number;
  /** Under the name, after the position and club. */
  detail?: string;
  /** Spoken after the name in place of `number` and `detail`. */
  spoken?: string;
  /** Values and buttons. They drop under the name when text is large. */
  children?: ReactNode;
}

/** One player in a draft list. Tapping the name opens his page over the draft room. */
export function PlayerLine({ player, number, detail, spoken, children }: PlayerLineProps) {
  const router = useRouter();
  const { fontScale } = useWindowDimensions();
  const label = [player.name, player.position, getTeamName(player.club), spoken ?? detail];
  return (
    <View style={[styles.row, fontScale > 1.3 && styles.stacked]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label.filter(Boolean).join(', ')}
        accessibilityHint="Opens the player’s page"
        onPress={() => router.push({ pathname: '/player/[id]', params: { id: player.id } })}
        style={({ pressed }) => [styles.name, pressed && styles.pressed]}
      >
        {number === undefined ? null : (
          <Text tone="secondary" maxFontSizeMultiplier={maxDenseFontScale} style={styles.number}>
            {number}
          </Text>
        )}
        <View style={styles.words}>
          <Text variant="strong">{player.name}</Text>
          <View style={styles.meta}>
            <Text variant="caption" tone="secondary">
              {player.position}
            </Text>
            <ClubTag club={player.club} />
            {detail ? (
              <Text variant="caption" tone="secondary">
                {detail}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    paddingVertical: space.sm,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  name: {
    flex: 1,
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  pressed: { opacity: 0.6 },
  number: { minWidth: 28, fontVariant: ['tabular-nums'] },
  words: { flex: 1, gap: 2 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.xs,
  },
});
