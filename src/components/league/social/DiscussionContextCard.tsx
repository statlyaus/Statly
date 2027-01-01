'use client';

import { X } from 'lucide-react';
import Link from 'next/link';

import { buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';
import type { SocialDiscussionContext } from '@/types/social';

/** The trade opens on the league's Trades tab; a player has a page of their own. */
function contextHref(context: SocialDiscussionContext, leagueId: string): string | null {
  if (context.type === 'trade') {
    return `/leagues/${encodeURIComponent(leagueId)}?tab=trades&tradeId=${encodeURIComponent(context.id)}`;
  }
  if (context.type === 'player') return `/players/${encodeURIComponent(context.id)}`;
  return null;
}

export default function DiscussionContextCard({
  context,
  leagueId,
  label = 'Context',
  onRemove,
}: {
  context: SocialDiscussionContext;
  /** The league of the message that was sent. Leave it out while the message is being written. */
  leagueId?: string;
  label?: string;
  onRemove?: () => void;
}): React.JSX.Element {
  const href = leagueId ? contextHref(context, leagueId) : null;

  return (
    <div className="ground-white my-1 bg-card p-3 text-foreground ring-1 ring-border">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-primary">
            {label}
          </p>
          <p className="mt-1 break-words text-sm font-semibold text-foreground">
            {href ? (
              <Link href={href} className={textLinkStyles}>
                {context.title}
              </Link>
            ) : (
              context.title
            )}
          </p>
          {context.subtitle ? (
            <p className="mt-1 text-xs text-muted-foreground">{context.subtitle}</p>
          ) : null}
        </div>
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className={buttonStyles({
              variant: 'ghost',
              size: 'md',
              className:
                'size-11 shrink-0 px-0 text-muted-foreground no-underline hover:bg-secondary hover:text-foreground',
            })}
            aria-label="Remove discussion context"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
