import { StyleSheet, Text as NativeText, type TextProps as NativeTextProps } from 'react-native';

import { colors } from '~/theme';

type Variant = 'title' | 'heading' | 'body' | 'strong' | 'caption' | 'label' | 'score';
type Tone = 'default' | 'secondary' | 'link' | 'danger' | 'success' | 'inverse';

export interface TextProps extends NativeTextProps {
  variant?: Variant;
  tone?: Tone;
}

/** The platform's own font, so it follows the phone's text size, bold text and legibility settings. */
export function Text({ variant = 'body', tone = 'default', style, ...props }: TextProps) {
  return (
    <NativeText
      {...(variant === 'title' || variant === 'heading'
        ? { accessibilityRole: 'header' as const }
        : {})}
      {...props}
      style={[styles[variant], { color: TONES[tone] }, style]}
    />
  );
}

const TONES: Record<Tone, string> = {
  default: colors.ink,
  secondary: colors.secondary,
  link: colors.cobalt,
  danger: colors.redText,
  success: colors.success,
  inverse: colors.white,
};

const styles = StyleSheet.create({
  title: { fontSize: 28, lineHeight: 34, fontWeight: '800' },
  heading: { fontSize: 20, lineHeight: 25, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22 },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '700' },
  score: { fontSize: 34, lineHeight: 41, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
