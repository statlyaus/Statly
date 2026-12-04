'use client';

import { useLinkStatus } from 'next/link';

/**
 * Put inside a trades list link: while its page is on the way, it marks the link as pending, so a
 * click shows at once that it worked. tradeStory.css does the rest: a filter (`list`) moves the
 * current-choice mark to the link and dims the list and the preview; a trade row (`trade`) highlights
 * the row and dims only the preview.
 */
export function FilterPending({ scope = 'list' }: { scope?: 'list' | 'trade' }) {
  const { pending } = useLinkStatus();
  return pending ? <span data-filter-pending={scope} hidden /> : null;
}
