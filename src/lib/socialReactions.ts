import {
  SOCIAL_REACTIONS,
  type SocialMessage,
  type SocialReaction,
  type SocialReactionChange,
} from '@/types/social';

/** The reactions once this coach has added theirs or taken it back. */
export function withReaction(
  reactions: readonly SocialReaction[],
  { emoji, reacted, coach }: Pick<SocialReactionChange, 'emoji' | 'reacted' | 'coach'>
): SocialReaction[] {
  const byEmoji = new Map(reactions.map((reaction) => [reaction.emoji, reaction.coaches]));
  const others = (byEmoji.get(emoji) ?? []).filter(({ memberId }) => memberId !== coach.memberId);
  byEmoji.set(emoji, reacted ? [...others, coach] : others);
  // One order everywhere, so a chip never jumps when somebody else reacts.
  return SOCIAL_REACTIONS.flatMap((known) => {
    const coaches = byEmoji.get(known);
    return coaches?.length ? [{ emoji: known, coaches }] : [];
  });
}

/** Applies one coach's reaction to the message it is on, where that message is on screen. */
export function applyReaction(
  messages: SocialMessage[],
  change: SocialReactionChange
): SocialMessage[] {
  return messages.map((message) =>
    message.id === change.messageId
      ? { ...message, reactions: withReaction(message.reactions ?? [], change) }
      : message
  );
}

/**
 * Only a page of messages carries reactions, chosen for its reader. A message that arrives without
 * them (sent, edited, or a live event) keeps the ones already on screen.
 */
export function keepReactions(next: SocialMessage, current?: SocialMessage): SocialMessage {
  return next.reactions || !current?.reactions ? next : { ...next, reactions: current.reactions };
}
