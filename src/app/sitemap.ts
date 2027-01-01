import type { MetadataRoute } from 'next';

import { clubChainsHref, tradeStoryHref } from '@/components/aflTradeStory/tradePageModel';
import { tradesListClubs } from '@/components/aflTradeStory/tradesListQuery';
import { STATLY_FANTASY_ORIGIN, STATLY_TIPPING_ORIGIN } from '@/lib/statlyOrigins';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

import { tradeBundleLoadFailed } from './(public)/afl/trades/tradeBundleLoadFailed';
import { SITE_ORIGIN } from './siteMetadata';

// Read at request time, like the trade pages: the approved bundle lives in a storage bucket, not the
// build. The CDN caches the answer (config/publicPageCaching.mjs).
export const dynamic = 'force-dynamic';

/**
 * Every public page a search engine should know about, so the graded trades get indexed from one
 * list instead of being found by crawling. Filtered list views (?year=, ?club=) stay out, as in
 * robots.txt. The trade pages are listed only while they are available.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paths = ['/', '/fixture', '/fixture/ladder', '/afl', '/afl/stories/jeremy-cameron'];
  const read = await publicTradeStoryReads.listStories();
  if (!read.available && read.reason === 'failed') tradeBundleLoadFailed();
  if (read.available) {
    const { stories } = read.value;
    paths.push(
      '/afl/trades',
      '/afl/trades/method',
      '/afl/trades/general-managers',
      ...stories.map((story) => tradeStoryHref(story.tradeId, 'public')),
      ...tradesListClubs(stories).map(({ clubId, name }) => clubChainsHref(clubId, name, 'public'))
    );
  }
  return [
    ...paths.map((path) => ({ url: `${SITE_ORIGIN}${path}` })),
    // The other two sites serve the same robots.txt, which is what lets this list speak for them.
    { url: `${STATLY_FANTASY_ORIGIN}/` },
    { url: `${STATLY_FANTASY_ORIGIN}/drafts/practice` },
    { url: `${STATLY_FANTASY_ORIGIN}/move-your-league` },
    { url: `${STATLY_TIPPING_ORIGIN}/` },
  ];
}
