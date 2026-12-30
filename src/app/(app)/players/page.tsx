import type { Metadata } from 'next';
import PlayersPageServer from './PlayersPageServer';
import type { JSX } from 'react';

export const metadata: Metadata = { title: 'Players' };

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string | string[]; q?: string | string[] }>;
}): Promise<JSX.Element> {
  const { season, q } = await searchParams;
  return (
    <PlayersPageServer
      season={Array.isArray(season) ? season[0] : season}
      search={Array.isArray(q) ? q[0] : q}
    />
  );
}
