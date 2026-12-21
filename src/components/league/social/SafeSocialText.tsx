import { focusOutline } from '@/components/ui/controlStyles';
import { FORMER_MEMBER_MENTION, MENTION_TOKEN_PATTERN } from '@/lib/socialMentions';
import type { SocialMention } from '@/types/social';

const URL_PATTERN = /(https?:\/\/[^\s<]+)/gi;
/** A stored `<@memberId>` token, captured whole so `split` keeps it. */
const MENTION_SPLIT_PATTERN = new RegExp(`(${MENTION_TOKEN_PATTERN.source})`, 'g');

interface SafeSocialTextProps {
  value: string;
  className?: string;
  /**
   * League chat: each `<@memberId>` token shows as a pill with the member's current team name, or
   * "@former member". Left out, the text shows as typed.
   */
  mentions?: readonly SocialMention[];
}

function safeExternalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export default function SafeSocialText({
  value,
  className = '',
  mentions,
}: SafeSocialTextProps): React.JSX.Element {
  const parts = value.split(URL_PATTERN);
  const teamNames = new Map(mentions?.map((mention) => [mention.memberId, mention.teamName]));

  return (
    <p className={`whitespace-pre-wrap break-words text-sm leading-6 text-foreground ${className}`}>
      {parts.map((part, index) => {
        const href = safeExternalUrl(part);
        if (!href) {
          if (!mentions) return <span key={`${index}:${part}`}>{part}</span>;
          // split() with the capturing token and its inner id group gives
          // [text, token, memberId, text, token, memberId, ...].
          const pieces = part.split(MENTION_SPLIT_PATTERN);
          return (
            <span key={`${index}:${part}`}>
              {pieces.map((piece, pieceIndex) => {
                if (pieceIndex % 3 === 0) return piece;
                if (pieceIndex % 3 === 2) return null;
                const teamName = teamNames.get(pieces[pieceIndex + 1]);
                return (
                  <span
                    key={pieceIndex}
                    data-mention
                    className="rounded-cut bg-product-accent px-1 font-semibold text-product-accent-foreground"
                  >
                    {teamName ? `@${teamName}` : FORMER_MEMBER_MENTION}
                  </span>
                );
              })}
            </span>
          );
        }
        return (
          <a
            key={`${index}:${part}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={`rounded-cut font-medium text-primary underline decoration-primary underline-offset-2 transition-colors hover:text-brand-bar-hover active:text-brand-bar-hover ${focusOutline}`}
          >
            {part}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        );
      })}
    </p>
  );
}
