import type { ReactNode } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { buttonStyles } from '@/components/ui/controlStyles';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { chooseMemberLeague } from '@/server/leagues/chooseMemberLeague';
import {
  loadMemberLeagueOptions,
  type MemberLeagueOption,
} from '@/server/leagues/memberLeagueOptions';

import { LeagueToolSwitcher } from './LeagueToolSwitcher';

interface LeagueToolPageProps {
  path: string;
  title: string;
  description: string;
  requestedLeagueId?: string;
  children: (context: { league: MemberLeagueOption; userId: string }) => ReactNode;
}

/**
 * Shell for the Tools pages that show one league's data. It only offers leagues the viewer has an
 * active team in, and opens on the one `chooseMemberLeague` picks; the league-scoped panels and APIs
 * rendered as children still authorize every read themselves.
 */
export async function LeagueToolPage({
  path,
  title,
  description,
  requestedLeagueId,
  children,
}: LeagueToolPageProps) {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(`/login?callbackUrl=${encodeURIComponent(path)}`);

  const leagues = await loadMemberLeagueOptions(userId);
  const league = await chooseMemberLeague(leagues, requestedLeagueId);

  return (
    <div className="mx-auto w-full max-w-[var(--app-shell-max-width)] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="heading-page text-foreground">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {league ? `${description} · ${league.name}` : description}
          </p>
        </div>
        {leagues.length > 1 && league ? (
          <LeagueToolSwitcher path={path} leagues={leagues} selectedLeagueId={league.id} />
        ) : null}
      </header>

      {league ? (
        children({ league, userId })
      ) : (
        <section className="border border-border bg-background p-6">
          <h2 className="heading-card text-foreground">You are not in a league yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Join a league with an invite code or create your own to see this page.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/leagues/join" className={buttonStyles({ variant: 'primary' })}>
              Join a league
            </Link>
            <Link href="/leagues/new" className={buttonStyles()}>
              Create a league
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
