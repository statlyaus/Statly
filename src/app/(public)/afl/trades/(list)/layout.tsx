import type { ReactNode } from 'react';

import { tradesListRow } from '@/components/aflTradeStory/tradesListQuery';
import { TradesRowsProvider } from '@/components/aflTradeStory/TradesRows';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

import { tradeBundleLoadFailed } from '../tradeBundleLoadFailed';

/**
 * Sends the browser every trade once. Next.js keeps a layout while only the address's query changes, so
 * a filter is answered from these and its page carries only the open trade. While the trades are
 * switched off there are none, and the page says so.
 */
export default async function TradesListLayout({ children }: { children: ReactNode }) {
  const read = await publicTradeStoryReads.listStories();
  if (!read.available && read.reason === 'failed') tradeBundleLoadFailed();
  const rows = read.available ? read.value.stories.map(tradesListRow) : [];
  return <TradesRowsProvider rows={rows}>{children}</TradesRowsProvider>;
}
