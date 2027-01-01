'use client';

import { useState } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { withReaction } from '@/lib/socialReactions';
import { cn } from '@/lib/utils';
import {
  SOCIAL_REACTIONS,
  type SocialMention,
  type SocialReaction,
  type SocialReactionEmoji,
} from '@/types/social';

const REACTION_NAMES: Record<SocialReactionEmoji, string> = {
  '👍': 'Thumbs up',
  '❤️': 'Love',
  '😂': 'Laugh',
  '😮': 'Wow',
  '👏': 'Applause',
  '🔥': 'Fire',
};

type OnReact = (emoji: SocialReactionEmoji, reacted: boolean) => void;

const hasReacted = (coaches: readonly SocialMention[], viewerMemberId: string) =>
  coaches.some(({ memberId }) => memberId === viewerMemberId);

/**
 * A message's reactions as the coach should see them: a press shows at once, and is taken back with
 * the reason if it does not go through. One at a time for each emoji, so two answers cannot cross.
 */
export function useMessageReactions(
  saved: readonly SocialReaction[],
  viewerMemberId: string,
  onReact: ((emoji: SocialReactionEmoji, reacted: boolean) => Promise<void>) | undefined
) {
  const [pending, setPending] = useState<{ emoji: SocialReactionEmoji; reacted: boolean }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const coach = { memberId: viewerMemberId, teamName: 'You' };
  const react: OnReact | undefined =
    onReact &&
    (async (emoji, reacted) => {
      if (pending.some((press) => press.emoji === emoji)) return;
      setPending((current) => [...current, { emoji, reacted }]);
      setError(null);
      try {
        await onReact(emoji, reacted);
      } catch (reactError) {
        setError(
          reactError instanceof Error ? reactError.message : 'Could not save your reaction.'
        );
      } finally {
        setPending((current) => current.filter((press) => press.emoji !== emoji));
      }
    });
  const reactions = pending.reduce<readonly SocialReaction[]>(
    (shown, press) => withReaction(shown, { ...press, coach }),
    saved
  );
  return { reactions, react, error };
}

/** The reactions under a message. Pressing one adds the coach's own, or takes it back. */
export function MessageReactions({
  reactions,
  error,
  viewerMemberId,
  own,
  onReact,
}: {
  reactions: readonly SocialReaction[];
  error: string | null;
  viewerMemberId: string;
  own: boolean;
  /** Leave it out when the coach cannot react; who did still shows. */
  onReact?: OnReact;
}): React.JSX.Element | null {
  if (reactions.length === 0 && !error) return null;
  return (
    // The chips sit on the bubble's lower edge, so they read as part of it.
    <div
      className={cn(
        'relative flex flex-wrap gap-1 px-2',
        reactions.length > 0 ? '-mt-1.5' : 'mt-1',
        own && 'justify-end'
      )}
    >
      {reactions.map(({ emoji, coaches }) => {
        const mine = hasReacted(coaches, viewerMemberId);
        const names = coaches
          .map(({ memberId, teamName }) => (memberId === viewerMemberId ? 'You' : teamName))
          .join(', ');
        return (
          // On a phone the chip stays slim inside a 44px target.
          <button
            key={emoji}
            type="button"
            aria-pressed={mine}
            aria-label={`${REACTION_NAMES[emoji]}: ${names}`}
            title={names}
            disabled={!onReact}
            onClick={() => onReact?.(emoji, !mine)}
            className={cn(
              buttonStyles({ variant: 'ghost', size: 'xs' }),
              'group/chip border-0 px-0 font-sans hover:bg-transparent max-md:-my-1.5 max-md:min-h-11 max-md:min-w-11'
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'inline-flex min-h-6 items-center gap-1 rounded-full border px-2 text-xs max-md:min-h-7 font-semibold tabular-nums text-foreground transition-colors group-enabled/chip:group-hover/chip:bg-secondary',
                mine ? 'border-primary bg-secondary' : 'border-border bg-card'
              )}
            >
              <span>{emoji}</span>
              <span>{coaches.length}</span>
            </span>
          </button>
        );
      })}
      {error ? (
        <p role="alert" className="w-full text-xs font-medium text-destructive-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The emoji a coach can react with, at the top of a message's options. */
export function ReactionPicker({
  reactions,
  viewerMemberId,
  onReact,
}: {
  reactions: readonly SocialReaction[];
  viewerMemberId: string;
  onReact: OnReact;
}): React.JSX.Element {
  return (
    <div role="group" aria-label="React" className="flex flex-wrap">
      {SOCIAL_REACTIONS.map((emoji) => {
        const coaches = reactions.find((reaction) => reaction.emoji === emoji)?.coaches ?? [];
        const mine = hasReacted(coaches, viewerMemberId);
        return (
          <button
            key={emoji}
            type="button"
            aria-pressed={mine}
            aria-label={REACTION_NAMES[emoji]}
            title={REACTION_NAMES[emoji]}
            onClick={() => onReact(emoji, !mine)}
            className={cn(
              buttonStyles({ variant: 'ghost' }),
              'size-11 px-0 text-xl font-normal',
              mine && 'bg-secondary'
            )}
          >
            <span aria-hidden="true">{emoji}</span>
          </button>
        );
      })}
    </div>
  );
}
