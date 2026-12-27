import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { SocialDiscussionContext, SocialMessage } from '@/types/social';

import { colors, space, touchTarget } from '~/theme';
import { Button } from '~/ui/Button';
import { Text } from '~/ui/Text';

import { ChatGif } from './ChatGif';
import { ChatText } from './ChatText';
import {
  chatTime,
  contextHref,
  isRemoved,
  plainText,
  teamNameOf,
  type MessageLine,
} from './chatModel';
import { MoreButton } from './MoreButton';
import type { Unsent } from './useOutbox';

/** The owner's chosen ground for other coaches' messages. */
const THEIRS = '#f1efe8';

interface MessageBubbleProps extends MessageLine {
  viewerMemberId: string | undefined;
  onMore: (message: SocialMessage) => void;
}

export const MessageBubble = memo(function MessageBubble({
  message,
  day,
  startsRun,
  viewerMemberId,
  onMore,
}: MessageBubbleProps) {
  const { isOwn, author, context } = message;
  const removed = isRemoved(message);
  const teamName = teamNameOf(author);
  const time = chatTime(message.createdAt);
  const mentionsYou =
    !isOwn && !!message.mentions?.some((mention) => mention.memberId === viewerMemberId);
  const from = isOwn ? 'You' : teamName;
  const said = removed ? 'Message removed' : plainText(message) || (message.gif ? 'GIF' : '');
  const more = () => onMore(message);

  return (
    <View style={startsRun ? styles.run : styles.next}>
      {day ? (
        <Text variant="label" tone="secondary" accessibilityRole="header" style={styles.day}>
          {day}
        </Text>
      ) : null}
      {startsRun ? (
        <View
          style={[styles.byline, isOwn && styles.own]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {isOwn ? null : (
            <Text variant="caption" style={styles.team}>
              {teamName}
            </Text>
          )}
          {isOwn || !author ? null : (
            <Text variant="caption" tone="secondary">
              {author.displayName}
            </Text>
          )}
          <Text variant="caption" tone="secondary">
            {time}
          </Text>
        </View>
      ) : null}
      <View style={[styles.line, isOwn && styles.ownLine]}>
        <View
          style={[
            styles.bubble,
            isOwn ? styles.ownBubble : styles.theirBubble,
            mentionsYou && styles.mentionsYou,
            removed && styles.removed,
          ]}
        >
          <Pressable
            accessible
            accessibilityLabel={`${from}, ${time}. ${mentionsYou ? 'Mentions you. ' : ''}${said}${message.editedAt && !removed ? '. Edited' : ''}`}
            accessibilityHint={removed ? undefined : 'Touch and hold for more'}
            onLongPress={removed ? undefined : more}
            style={styles.words}
          >
            {mentionsYou ? (
              <Text variant="label" style={{ color: colors.tintText }}>
                Mentions you
              </Text>
            ) : null}
            {removed ? (
              <Text tone="secondary">Message removed</Text>
            ) : (
              <>
                {message.content ? (
                  <ChatText content={message.content} mentions={message.mentions} />
                ) : null}
                {message.gif ? <ChatGif gif={message.gif} /> : null}
                {message.editedAt ? (
                  <Text variant="caption" tone="secondary">
                    Edited
                  </Text>
                ) : null}
              </>
            )}
          </Pressable>
          {context && !removed ? <ContextCard context={context} /> : null}
        </View>
        {removed ? null : (
          <MoreButton
            label={isOwn ? 'More for your message' : `More for the message from ${teamName}`}
            onPress={more}
          />
        )}
      </View>
    </View>
  );
});

/** The trade or player a message is about, which opens it. */
function ContextCard({ context }: { context: SocialDiscussionContext }) {
  const router = useRouter();
  const href = contextHref(context);
  const words = (
    <>
      <View style={styles.cardWords}>
        <Text variant="strong">{context.title}</Text>
        {context.subtitle ? (
          <Text variant="caption" tone="secondary">
            {context.subtitle}
          </Text>
        ) : null}
      </View>
      {href ? <Ionicons name="chevron-forward" size={18} color={colors.cobalt} /> : null}
    </>
  );
  if (!href) return <View style={styles.card}>{words}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${context.type}: ${context.title}`}
      onPress={() => router.push(href)}
      android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {words}
    </Pressable>
  );
}

interface UnsentBubbleProps {
  message: Unsent;
  onRetry: () => void;
  onDiscard: () => void;
}

/** A message on its way, or one that did not get there and can be tried again. */
export function UnsentBubble({ message, onRetry, onDiscard }: UnsentBubbleProps) {
  return (
    <View style={styles.next}>
      <View style={[styles.line, styles.ownLine]}>
        <View style={[styles.bubble, styles.ownBubble, styles.words]}>
          <Text>{message.content}</Text>
          {message.error ? null : (
            <Text variant="caption" tone="secondary">
              Sending
            </Text>
          )}
        </View>
      </View>
      {message.error ? (
        <View style={styles.failed}>
          <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
            {`Not sent. ${message.error}`}
          </Text>
          <View style={styles.failedActions}>
            <Button title="Discard" variant="plain" onPress={onDiscard} />
            <Button title="Send again" variant="outline" onPress={onRetry} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  run: { paddingTop: space.md },
  next: { paddingTop: space.xs },
  day: { textAlign: 'center', paddingBottom: space.md },
  byline: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 6,
    paddingBottom: space.xs,
  },
  team: { fontWeight: '700' },
  own: { justifyContent: 'flex-end' },
  line: { flexDirection: 'row', alignItems: 'center' },
  ownLine: { flexDirection: 'row-reverse' },
  bubble: { maxWidth: '80%', flexShrink: 1, borderRadius: 4 },
  theirBubble: { backgroundColor: THEIRS },
  ownBubble: { backgroundColor: colors.tint },
  mentionsYou: { backgroundColor: colors.white, borderWidth: 2, borderColor: colors.cobalt },
  removed: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.hairline,
  },
  words: { paddingHorizontal: space.md, paddingVertical: 7, gap: 2 },
  card: {
    minHeight: touchTarget,
    margin: space.xs,
    marginTop: 0,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  cardWords: { flexShrink: 1, flexGrow: 1 },
  pressed: { opacity: 0.7 },
  failed: { alignItems: 'flex-end', paddingTop: space.xs },
  failedActions: { flexDirection: 'row', gap: space.sm, paddingTop: space.xs },
});
