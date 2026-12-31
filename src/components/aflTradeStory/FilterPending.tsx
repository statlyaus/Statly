'use client';

import { useLinkStatus } from 'next/link';

/**
 * Put inside a trade's row: while its page is on the way, it marks the row as pending, so a click shows
 * at once that it worked. tradeStory.css highlights the row and dims the preview.
 */
export function FilterPending() {
  const { pending } = useLinkStatus();
  return pending ? <span data-filter-pending hidden /> : null;
}
