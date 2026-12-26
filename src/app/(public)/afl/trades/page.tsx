import type { Metadata } from 'next';

import { publicPageMetadata } from '@/app/siteMetadata';
import { TradesListPage } from '@/components/aflTradeStory/TradesListPage';
import {
  filterTrades,
  parseTradesListQuery,
  tradesListUnrecognised,
} from '@/components/aflTradeStory/tradesListQuery';
import { selectedTrade } from '@/components/aflTradeStory/tradesPreviewModel';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

import { tradeBundleLoadFailed } from './tradeBundleLoadFailed';
import { TradesUnavailable } from './TradesUnavailable';

export const dynamic = 'force-dynamic';

// Filtered and previewing copies (?year=, ?club=, ?trade=) point back at the list itself.
const metadata: Metadata = publicPageMetadata({
  title: 'AFL trades, valued | Statly',
  description:
    'Every AFL trade since 2019: what each club gave and got, valued by what the players went on to do.',
  path: '/afl/trades',
});

/** While the pages are off, the "not available" answer is not for search engines to index. */
export async function generateMetadata(): Promise<Metadata> {
  const read = await publicTradeStoryReads.listStories();
  return read.available ? metadata : { ...metadata, robots: { index: false, follow: false } };
}

/**
 * The public list of graded trades, newest year first, from the owner-approved bundle, with one trade
 * open in the preview. The preview's story is a lookup in the same loaded bundle, not a second read.
 */
export default async function PublicTradesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const read = await publicTradeStoryReads.listStories();
  if (!read.available && read.reason === 'failed') tradeBundleLoadFailed();
  if (!read.available) return <TradesUnavailable />;
  const params = await searchParams;
  const query = parseTradesListQuery(params, read.value.stories);
  // A trade the address names stays open when a search leaves it out of the list.
  const { stories } = read.value;
  const named = filterTrades(stories, { ...query, search: undefined }).find(
    ({ tradeId }) => tradeId === query.trade
  );
  const selected = named ?? selectedTrade(filterTrades(stories, query), null);
  const story = selected ? await publicTradeStoryReads.loadStory(selected.tradeId) : null;
  if (story?.available === false && story.reason === 'failed') tradeBundleLoadFailed();
  const preview = story?.available ? story.value : null;
  return (
    <TradesListPage
      list={read.value}
      query={query}
      preview={preview}
      unrecognised={tradesListUnrecognised(params, read.value.stories)}
    />
  );
}
