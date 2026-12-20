import type { ReactNode } from 'react';

import { SherrinMark } from '@/components/brand/StatlyWordmark';
import { cn } from '@/lib/utils';

type EmptyStateProps = {
  /** Why the view is empty, in one sentence (style guide, "Copy patterns"). */
  message: string;
  /** Optional quiet follow-up line (e.g. clarifying how the feature works once populated). */
  detail?: string;
  /** The one way forward: a `buttonStyles` button or a `textLinkStyles` link. */
  action?: ReactNode;
  /** `inline` renders a compact horizontal banner when forms or actions follow below. */
  layout?: 'stacked' | 'inline';
  className?: string;
} & (
  | { title?: undefined; headingLevel?: undefined; titleId?: undefined; comingSoon?: undefined }
  | {
      title: string;
      headingLevel: 1 | 2 | 3;
      /** For a surrounding section's `aria-labelledby`. */
      titleId?: string;
      /** A feature not built yet: the "Coming soon" label and the dashed cobalt edge. */
      comingSoon?: boolean;
    }
);

/**
 * The one empty state (style guide, "Numbers, empty states, loading"; ticket 14b): the hand-drawn
 * Sherrin rolls in and rocks (owner, 2026-11-29), then a sentence and one way forward. One per view;
 * a one-line empty inside a list stays text.
 */
export function EmptyState({
  message,
  detail,
  action,
  layout = 'stacked',
  className,
  title,
  headingLevel,
  titleId,
  comingSoon,
}: EmptyStateProps): React.JSX.Element {
  const Heading = `h${headingLevel ?? 2}` as const;

  if (layout === 'inline') {
    return (
      <div
        className={cn(
          'flex flex-col items-start gap-4 rounded-cut border border-border bg-muted/40 px-5 py-4 text-left sm:flex-row sm:items-center',
          comingSoon && 'border-2 border-dashed border-primary',
          className
        )}
      >
        <SherrinMark className="w-16 shrink-0 origin-[50%_85%] text-foreground motion-safe:animate-sherrin-roll" />
        <div className="min-w-0 flex-1 space-y-1">
          {comingSoon ? (
            <span className="block font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-primary">
              Coming soon
            </span>
          ) : null}
          {title ? (
            <Heading id={titleId} className="font-display text-lg font-extrabold text-foreground">
              {title}
            </Heading>
          ) : null}
          <p
            className={cn('text-sm font-medium text-foreground', title && 'text-muted-foreground')}
          >
            {message}
          </p>
          {detail ? <p className="font-sans text-xs text-muted-foreground">{detail}</p> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 px-6 py-12 text-center',
        comingSoon && 'border-2 border-dashed border-primary',
        className
      )}
    >
      <SherrinMark className="w-28 origin-[50%_85%] text-foreground motion-safe:animate-sherrin-roll" />
      {comingSoon ? (
        <span className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-primary">
          Coming soon
        </span>
      ) : null}
      {title ? (
        <Heading id={titleId} className="font-display text-2xl font-extrabold">
          {title}
        </Heading>
      ) : null}
      <p className={cn('max-w-prose text-base', title && 'text-muted-foreground')}>{message}</p>
      {detail ? (
        <p className="max-w-prose font-sans text-sm text-muted-foreground">{detail}</p>
      ) : null}
      {action}
    </div>
  );
}
