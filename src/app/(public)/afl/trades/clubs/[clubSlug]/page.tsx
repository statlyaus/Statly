import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';

import { publicPageMetadata } from '@/app/siteMetadata';
import { ClubChainsPage } from '@/components/aflTradeStory/ClubChainsPage';
import { clubChainsHref } from '@/components/aflTradeStory/tradePageModel';

import { tradeBundleLoadFailed } from '../../tradeBundleLoadFailed';
import { TradesUnavailable } from '../../TradesUnavailable';
import { resolvePublicClubRoute } from '../publicClubRoute';

// Built on its first visit after a deploy and kept until the next one, like each trade page.
export function generateStaticParams() {
  return [];
}

type Params = { params: Promise<{ clubSlug: string }> };

const getPublicClubRoute = cache(resolvePublicClubRoute);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const route = await getPublicClubRoute((await params).clubSlug);
  if (route.kind === 'missing')
    return { title: 'Page not found | Statly', robots: { index: false, follow: false } };
  if (route.kind !== 'club')
    return { title: 'AFL club trades | Statly', robots: { index: false, follow: false } };
  const club = route.model.chains.clubName;
  return publicPageMetadata({
    title: `${club} trade chains | Statly`,
    description: `Every chain of trades ${club} has made since 2019, and what each has returned in PAV.`,
    // The club page's address, as the sitemap lists it.
    path: clubChainsHref(route.model.chains.clubId, club, 'public'),
  });
}

/** Every trade chain of one club, from the owner-approved bundle. */
export default async function PublicClubChainsPage({ params }: Params) {
  const route = await getPublicClubRoute((await params).clubSlug);
  if (route.kind === 'failed') tradeBundleLoadFailed();
  if (route.kind === 'unavailable') return <TradesUnavailable />;
  if (route.kind === 'missing') notFound();
  if (route.kind === 'moved') permanentRedirect(route.href);
  return <ClubChainsPage model={route.model} />;
}
