import { redirect } from 'next/navigation';

import { parseFixtureRound } from '@/lib/matchMapper';

/** Retired route: a round's AFL matches, with their scores and pages, are on the fixture. */
export default async function RoundMatchesPage({
  params,
}: {
  params: Promise<{ round: string }>;
}): Promise<never> {
  const round = parseFixtureRound((await params).round);
  redirect(round === null ? '/fixture' : `/fixture?round=${round}`);
}
