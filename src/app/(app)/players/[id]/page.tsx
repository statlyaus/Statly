import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PlayerDetail } from '@/components/players/PlayerDetail';
import { getPlayerDetail } from '@/server/players/getPlayerDetail';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const player = await getPlayerDetail(id);
  return { title: player ? `${player.name} | Statly` : 'Player | Statly' };
}

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const player = await getPlayerDetail(id);

  if (!player) {
    notFound();
  }

  return <PlayerDetail player={player} />;
}
