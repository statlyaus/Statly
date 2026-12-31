import { clubChainsHref } from '@/components/aflTradeStory/tradePageModel';
import { tradesListClubs } from '@/components/aflTradeStory/tradesListQuery';
import type { AflTradeClubChainsModel } from '@/server/aflTradeIntelligence/development/tradeStorySamples';
import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

import { parseTradeRouteId } from '../tradeRouteParams';

export type PublicClubRoute =
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'missing' }
  | { readonly kind: 'moved'; readonly href: string }
  | {
      readonly kind: 'club';
      readonly model: AflTradeClubChainsModel;
      /** Every trade, for the club's place among the others. */
      readonly stories: StoriesList;
    };

type StoriesList = readonly AflTradeStorySampleSummary[];

const clubIdBySlugCache = new WeakMap<StoriesList, Map<string, string | null>>();

function clubIdForSlug(stories: StoriesList, slug: string): string | null {
  let index = clubIdBySlugCache.get(stories);
  if (!index) {
    index = new Map<string, string | null>();
    for (const club of tradesListClubs(stories)) {
      index.set(club.slug, index.has(club.slug) ? null : club.clubId);
    }
    clubIdBySlugCache.set(stories, index);
  }
  return index.get(slug) ?? null;
}

/**
 * What one club page address points at. The address is the club's name as an address word
 * (`/afl/trades/clubs/western-bulldogs`). The pages were first addressed by the bundle's club id
 * (`club:03f9…`); an old address that still names a club moves to its new one for good, so shared
 * links keep working, and so does the club's word in any letter case. A word two clubs share names
 * neither.
 */
export async function resolvePublicClubRoute(value: string): Promise<PublicClubRoute> {
  const key = parseTradeRouteId(value);
  if (key === null) return { kind: 'missing' };
  const list = await publicTradeStoryReads.listStories();
  if (!list.available) return { kind: list.reason === 'failed' ? 'failed' : 'unavailable' };
  const clubId = clubIdForSlug(list.value.stories, key.toLowerCase());
  const read = await publicTradeStoryReads.loadClubChains(clubId ?? key);
  if (!read.available) return { kind: read.reason === 'failed' ? 'failed' : 'unavailable' };
  if (read.value === null) return { kind: 'missing' };
  if (clubId !== null && key === key.toLowerCase())
    return { kind: 'club', model: read.value, stories: list.value.stories };
  const { clubId: resolvedClubId, clubName } = read.value.chains;
  return { kind: 'moved', href: clubChainsHref(resolvedClubId, clubName, 'public') };
}
