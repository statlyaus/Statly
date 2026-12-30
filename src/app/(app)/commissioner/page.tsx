import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import CommissionerWorkspace from '@/components/commissioner/CommissionerWorkspace';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles } from '@/components/ui/controlStyles';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { chooseMemberLeague } from '@/server/leagues/chooseMemberLeague';
import { loadCommissionerLeagues } from '@/server/leagues/commissionerReadModel';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Commissioner' };

export default async function CommissionerPage({
  searchParams,
}: {
  searchParams?: Promise<{ league?: string }>;
}) {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect('/login?next=%2Fcommissioner');

  const [leagues, query] = await Promise.all([
    loadCommissionerLeagues(userId),
    searchParams ?? Promise.resolve({ league: undefined }),
  ]);

  if (leagues.length === 0) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <EmptyState
          title="Commissioner"
          headingLevel={1}
          message="Commissioner tools appear here for leagues you own. Create a league to manage its managers and settings."
          action={
            <Link href="/leagues/new" className={buttonStyles({ variant: 'primary' })}>
              Create a league
            </Link>
          }
        />
      </div>
    );
  }

  const selected = (await chooseMemberLeague(leagues, query.league)) ?? leagues[0];

  return <CommissionerWorkspace leagues={leagues} selectedLeagueId={selected.id} />;
}
