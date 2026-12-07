import { clubChainsHref } from '@/components/aflTradeStory/tradePageModel';
import { tradesListClubs } from '@/components/aflTradeStory/tradesListQuery';
import type { AflTradeClubChainsModel } from '@/server/aflTradeIntelligence/development/tradeStorySamples';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

import { parseTradeRouteId } from '../tradeRouteParams';

export type PublicClubRoute =
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'missing' }
  | { readonly kind: 'moved'; readonly href: string }
  | { readonly kind: 'club'; readonly model: AflTradeClubChainsModel };

/**
 * What one club page address points at. The address is the club's name as an address word
 * (`/afl/trades/clubs/western-bulldogs`). The pages were first addressed by the bundle's club id
 * (`club:03f9…`); an old address that still names a club moves to its new one for good, so shared
 * links keep working. A word two clubs share names neither.
 */
export async function resolvePublicClubRoute(value: string): Promise<PublicClubRoute> {
  const key = parseTradeRouteId(value);
  if (key === null) return { kind: 'missing' };
  const list = await publicTradeStoryReads.listStories();
  if (!list.available) return { kind: list.reason === 'failed' ? 'failed' : 'unavailable' };
  const named = tradesListClubs(list.value.stories).filter(({ slug }) => slug === key);
  const club = named.length === 1 ? named[0]! : null;
  const read = await publicTradeStoryReads.loadClubChains(club?.clubId ?? key);
  if (!read.available) return { kind: read.reason === 'failed' ? 'failed' : 'unavailable' };
  if (read.value === null) return { kind: 'missing' };
  if (club !== null) return { kind: 'club', model: read.value };
  const { clubId, clubName } = read.value.chains;
  return { kind: 'moved', href: clubChainsHref(clubId, clubName, 'public') };
}
