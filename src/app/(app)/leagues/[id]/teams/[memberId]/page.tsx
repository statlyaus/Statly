import type { Metadata } from 'next';
import type React from 'react';

export const metadata: Metadata = { title: 'Team' };
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { NotLeagueMember } from '@/components/league/NotLeagueMember';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, tableStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';
import { loadAuthorizedLeagueTeamRoster } from '@/server/leagues/teamRosterReadModel';

export const dynamic = 'force-dynamic';

export default async function LeagueTeamRosterPage({
  params,
}: {
  params: Promise<{ id: string; memberId: string }>;
}): Promise<React.ReactElement> {
  const { id: leagueId, memberId } = await params;
  const viewerUserId = await getAuthenticatedUserIdFromServerContext();
  const result = await loadAuthorizedLeagueTeamRoster({ leagueId, memberId, viewerUserId });

  if (!result.ok && result.status === 'forbidden' && viewerUserId) {
    return <NotLeagueMember leagues={await loadMemberLeagueOptions(viewerUserId)} />;
  }
  if (!result.ok) notFound();

  const { roster } = result;
  const leagueHref = `/leagues/${encodeURIComponent(leagueId)}`;
  const standingsHref = `${leagueHref}?tab=standings`;
  const tradeHref = `${leagueHref}/trades?ownerMemberId=${encodeURIComponent(roster.memberId)}`;

  return (
    <div className="min-h-screen bg-muted px-4 py-6 text-foreground sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[var(--app-shell-max-width)]">
        <Link
          href={standingsHref}
          className="inline-flex min-h-10 items-center text-sm font-semibold text-brand-bar underline decoration-transparent underline-offset-4 transition-colors hover:decoration-current focus:outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-product-ring"
        >
          Back to standings
        </Link>

        <header className="mt-5 border-b border-border pb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Team roster
          </p>
          <h1 className="heading-page mt-2 text-foreground break-words">{roster.teamName}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {roster.players.length} rostered {roster.players.length === 1 ? 'player' : 'players'}
          </p>
          <Link
            href={roster.isYours ? `${leagueHref}?tab=lineup` : tradeHref}
            className={buttonStyles({ variant: 'primary', className: 'mt-4' })}
          >
            {roster.isYours ? 'Set your lineup' : 'Offer a trade'}
          </Link>
        </header>

        <section className={cn(tableStyles.frame, 'mt-6')}>
          {roster.players.length > 0 ? (
            <table className={tableStyles.table}>
              <thead>
                <tr className={tableStyles.headRow}>
                  <th scope="col" className={tableStyles.th}>
                    Player
                  </th>
                  <th scope="col" className={tableStyles.th}>
                    Club
                  </th>
                  <th scope="col" className={tableStyles.th}>
                    Position
                  </th>
                </tr>
              </thead>
              <tbody>
                {roster.players.map((player) => (
                  <tr key={player.id} className={tableStyles.row}>
                    <td className={cn(tableStyles.td, 'font-medium text-foreground')}>
                      <Link
                        href={`/players/${encodeURIComponent(player.id)}`}
                        className={cn(textLinkStyles, 'inline-flex min-h-11 items-center')}
                      >
                        {player.name}
                      </Link>
                    </td>
                    <td className={cn(tableStyles.td, 'text-muted-foreground')}>{player.club}</td>
                    <td className={cn(tableStyles.td, 'text-muted-foreground')}>
                      {player.position}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState message="This team has no rostered players yet." />
          )}
        </section>
      </div>
    </div>
  );
}
