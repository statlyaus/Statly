import type { ReactNode } from 'react';

import { SherrinMark } from '@/components/brand/StatlyWordmark';
import { cn } from '@/lib/utils';

type EmptyStateProps = {
  /** Why the view is empty, in one sentence (style guide, "Copy patterns"). */
  message: string;
  /** The one way forward: a `buttonStyles` button or a `textLinkStyles` link. */
  action?: ReactNode;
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
  action,
  className,
  title,
  headingLevel,
  titleId,
  comingSoon,
}: EmptyStateProps): React.JSX.Element {
  const Heading = `h${headingLevel ?? 2}` as const;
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
      {action}
    </div>
  );
}
