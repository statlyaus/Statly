import type { Metadata } from 'next';
import PlayersPageServer from './PlayersPageServer';
import type { JSX } from 'react';

export const metadata: Metadata = { title: 'Players' };

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<Record<'season' | 'q' | 'league', string | string[] | undefined>>;
}): Promise<JSX.Element> {
  const { season, q, league } = await searchParams;
  return (
    <PlayersPageServer
      season={Array.isArray(season) ? season[0] : season}
      search={Array.isArray(q) ? q[0] : q}
      league={Array.isArray(league) ? league[0] : league}
    />
  );
}
