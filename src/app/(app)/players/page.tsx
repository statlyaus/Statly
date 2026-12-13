import type { Metadata } from 'next';
import PlayersPageServer from './PlayersPageServer';
import type { JSX } from 'react';

export const metadata: Metadata = { title: 'Players | Statly' };

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string | string[] }>;
}): Promise<JSX.Element> {
  const { season } = await searchParams;
  return <PlayersPageServer season={Array.isArray(season) ? season[0] : season} />;
}
