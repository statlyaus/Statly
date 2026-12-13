import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import CommissionerWorkspace from '@/components/commissioner/CommissionerWorkspace';
import { buttonStyles } from '@/components/ui/controlStyles';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { LAST_LEAGUE_ID_COOKIE, parseLeaguePreference } from '@/lib/uiPreferences';
import { loadCommissionerLeagues } from '@/server/leagues/commissionerReadModel';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Commissioner | Statly' };

export default async function CommissionerPage({
  searchParams,
}: {
  searchParams?: Promise<{ league?: string }>;
}) {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect('/login?next=%2Fcommissioner');

  const [leagues, query, cookieStore] = await Promise.all([
    loadCommissionerLeagues(userId),
    searchParams ?? Promise.resolve({ league: undefined }),
    Promise.resolve()
      .then(() => cookies())
      .catch(() => null),
  ]);

  if (leagues.length === 0) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold text-foreground">Commissioner</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Commissioner tools appear here for leagues you own. Create a league to manage its managers
          and settings.
        </p>
        <Link
          href="/leagues/new"
          className={buttonStyles({ variant: 'primary', className: 'mt-6' })}
        >
          Create a league
        </Link>
      </div>
    );
  }

  const preferredLeagueId =
    parseLeaguePreference(query.league) ??
    parseLeaguePreference(cookieStore?.get(LAST_LEAGUE_ID_COOKIE)?.value);
  const selectedLeagueId =
    leagues.find((league) => league.id === preferredLeagueId)?.id ?? leagues[0].id;

  return <CommissionerWorkspace leagues={leagues} selectedLeagueId={selectedLeagueId} />;
}
