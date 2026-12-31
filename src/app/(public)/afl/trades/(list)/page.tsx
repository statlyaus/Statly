import type { Metadata } from 'next';

import { publicPageMetadata } from '@/app/siteMetadata';
import { TradePreview } from '@/components/aflTradeStory/TradePreview';
import { TradesListPage } from '@/components/aflTradeStory/TradesListPage';
import {
  parseTradesListQuery,
  tradesListUnrecognised,
} from '@/components/aflTradeStory/tradesListQuery';
import { openTrade } from '@/components/aflTradeStory/tradesPreviewModel';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

import { tradeBundleLoadFailed } from '../tradeBundleLoadFailed';
import { TradesUnavailable } from '../TradesUnavailable';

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
 * open in the preview. The preview's story is a lookup in the same loaded bundle, not a second read. The
 * trades themselves come from the layout, which the browser keeps while the filters change.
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
  const { stories, source } = read.value;
  const query = parseTradesListQuery(params, stories);
  const selected = openTrade(stories, query);
  const story = selected ? await publicTradeStoryReads.loadStory(selected.tradeId) : null;
  if (story?.available === false && story.reason === 'failed') tradeBundleLoadFailed();
  const preview = story?.available ? story.value : null;
  return (
    <TradesListPage
      query={query}
      sourceLabel={source.label}
      preview={
        preview ? (
          <div key={preview.story.trade.id} className="trades-enter">
            <TradePreview model={preview} stories={stories} query={query} />
          </div>
        ) : null
      }
      unrecognised={tradesListUnrecognised(params, stories)}
    />
  );
}
