import { Linking } from 'react-native';

import type { SocialMention } from '@/types/social';

import { colors } from '~/theme';
import { Text, type TextProps } from '~/ui/Text';

import { textParts } from './chatModel';

interface ChatTextProps extends TextProps {
  content: string;
  /** League chat only: without it a mention shows as typed. */
  mentions?: readonly SocialMention[];
}

/** A coach's own words, with links that open and mentions under each team's current name. */
export function ChatText({ content, mentions, ...props }: ChatTextProps) {
  return (
    <Text {...props}>
      {textParts(content, mentions).map((part, index) =>
        part.kind === 'link' ? (
          <Text
            key={index}
            tone="link"
            accessibilityRole="link"
            style={{ textDecorationLine: 'underline' }}
            onPress={() => void Linking.openURL(part.url)}
          >
            {part.text}
          </Text>
        ) : part.kind === 'mention' ? (
          <Text key={index} variant="strong" style={{ color: colors.tintText }}>
            {part.text}
          </Text>
        ) : (
          part.text
        )
      )}
    </Text>
  );
}
