import { ChevronRight } from 'lucide-react';

import { focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

/**
 * Show-and-hide controls, following Apple's Disclosure controls guidance (style guide
 * "Disclosure"). Hide detail until it is wanted; the facts a page is for stay outside.
 *
 * - A native `<details>` is the default. Its `<summary>` takes `disclosureSummary` plus its own
 *   type style: a 44px target, the dashed focus outline, and the browser's own triangle, which
 *   points right while hidden and down while shown. Never make a summary `flex` or `list-none`:
 *   that removes the triangle.
 * - A `<button aria-expanded aria-controls>` that opens a row, list or section in place (when the
 *   state has to live in React) shows `DisclosureChevron`, the same right-then-down triangle.
 * - A disclosure button, pointing down while hidden and up while shown, is only for extra options
 *   that belong to one control, sits next to that control, and appears at most once in a view.
 *
 * The label names what opens ("Trade history", "Evidence used (3)"), never a bare "More".
 */
export const disclosureSummary = `min-h-11 cursor-pointer content-center marker:text-muted-foreground ${focusOutline}`;

export function DisclosureChevron({
  open,
  className,
  strokeWidth,
}: {
  open: boolean;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <ChevronRight
      aria-hidden="true"
      strokeWidth={strokeWidth}
      className={cn('size-4 shrink-0 motion-safe:transition-transform', open && 'rotate-90', className)}
    />
  );
}
