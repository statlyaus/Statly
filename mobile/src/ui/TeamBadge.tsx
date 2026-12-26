import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import type { TeamSymbolFraming } from '@/lib/teamSymbol';

import { colors } from '~/theme';

import { Text } from './Text';

interface TeamBadgeProps {
  name: string;
  logoUrl?: string | null;
  framing?: TeamSymbolFraming;
  size?: number;
}

/** A coach's team symbol, or the first letter of the team. Decorative: the name is always beside it. */
export function TeamBadge({ name, logoUrl, framing, size = 36 }: TeamBadgeProps) {
  const box = { width: size, height: size, borderRadius: size / 6 };
  return (
    <View
      style={[styles.box, box]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {logoUrl ? (
        <Image
          source={{ uri: logoUrl }}
          style={{ width: size, height: size, transform: [{ scale: framing?.zoom ?? 1 }] }}
          contentFit="cover"
          contentPosition={{
            left: `${framing?.positionX ?? 50}%`,
            top: `${framing?.positionY ?? 50}%`,
          }}
        />
      ) : (
        <Text
          variant="strong"
          allowFontScaling={false}
          style={{ fontSize: size * 0.45, lineHeight: size * 0.6 }}
        >
          {name.trim().charAt(0).toUpperCase() || '?'}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.stone,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
