import { cn } from '@/lib/utils';

/**
 * The disclosure chevron at the trailing end of a list row that opens another page (Apple HIG,
 * Lists and tables: a row people drill into shows a disclosure indicator). Drawn in the marker icon
 * style (style guide, Icons), 16px, decorative: the row's link text says where it goes.
 */
export function RowChevron({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-row-chevron=""
      className={cn('size-4 shrink-0 text-muted-foreground', className)}
    >
      <path d="M9.4 5.8c2.2 1.9 4.2 4 5.8 6.3-1.7 2.2-3.6 4.2-5.8 6.1" />
    </svg>
  );
}
