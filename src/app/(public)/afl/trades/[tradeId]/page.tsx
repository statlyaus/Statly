import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AflTradeStoryPage, headline } from '@/components/aflTradeStory/AflTradeStoryPage';
import { tradeShareCardModel } from '@/components/aflTradeStory/shareCardModel';
import { tradeStoryHref } from '@/components/aflTradeStory/tradePageModel';
import { tradePageTitle } from '@/components/aflTradeStory/tradeTitle';
import { publicPageMetadata } from '@/app/siteMetadata';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

import { parseTradeRouteId } from '../tradeRouteParams';
import { tradeBundleLoadFailed } from '../tradeBundleLoadFailed';
import { TradesUnavailable } from '../TradesUnavailable';

// Built on its first visit after a deploy and kept until the next one, so a click from a club page
// reuses it instead of building the trade again. The approved bundle only changes with a deploy.
export function generateStaticParams() {
  return [];
}

type Params = { params: Promise<{ tradeId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const tradeId = parseTradeRouteId((await params).tradeId);
  const read = tradeId === null ? null : await publicTradeStoryReads.loadStory(tradeId);
  if (read?.available === false)
    return { title: 'AFL trade | Statly', robots: { index: false, follow: false } };
  if (read === null || read.value === null)
    return { title: 'Page not found | Statly', robots: { index: false, follow: false } };
  const { story } = read.value;
  const path = tradeStoryHref(story.trade.id, 'public');
  return publicPageMetadata({
    title: tradePageTitle(story),
    description: `${headline(read.value)}. What each club gave and got in the ${story.trade.year} trade, valued in PAV.`,
    path,
    type: 'article',
    // The share card a link to this trade shows on Reddit, X, Facebook and in chats.
    image: {
      url: `${path}/share-card`,
      width: 1200,
      height: 630,
      alt: tradeShareCardModel(read.value).alt,
    },
  });
}

/** One trade's public page: the owner-approved bundle's story, unavailable or not found otherwise. */
export default async function PublicTradeStoryPage({ params }: Params) {
  const tradeId = parseTradeRouteId((await params).tradeId);
  if (tradeId === null) notFound();
  const read = await publicTradeStoryReads.loadStory(tradeId);
  if (!read.available)
    return read.reason === 'failed' ? tradeBundleLoadFailed() : <TradesUnavailable />;
  if (read.value === null) notFound();
  return <AflTradeStoryPage model={read.value} />;
}
