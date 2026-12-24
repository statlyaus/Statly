'use client';

import { useEffect, useState } from 'react';

import { TeamMark } from '@/components/scores/MatchupScore';
import { tableStyles } from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { cn } from '@/lib/utils';
import type { PastSeason, PastSeasons } from '@/server/leagues/pastSeasons';

import { PremierBanner } from './PremierBanner';
import { CHAMPION_NOTE, formatRecord } from './standingsFormat';

type PastSeasonResult = NonNullable<PastSeason['result']>;
type Teams = PastSeasons['teams'];

const LOAD_ERROR = 'Past seasons did not load. Try again in a few minutes.';

/** By the start of the bracket key (`SF_1_V_4`); the seeds in the rest of it mean little a year on. */
const FINAL_NAME: Record<string, string> = {
  EF: 'Elimination Final',
  QF: 'Qualifying Final',
  SF: 'Semi Final',
  PF: 'Preliminary Final',
  GF: 'Grand Final',
};

/**
 * Every season before the current one: who won it, its final ladder and its finals. Read only, with no
 * links: the league's round and team pages always show the current season.
 */
export function StandingsPastSeasons({
  leagueId,
  currentUserId,
}: {
  leagueId: string;
  currentUserId?: string;
}): React.JSX.Element {
  const [data, setData] = useState<PastSeasons | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setFailed(false);
    authenticatedFetch(`/api/leagues/${encodeURIComponent(leagueId)}/seasons`, {}, currentUserId)
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: PastSeasons;
        } | null;
        if (cancelled) return;
        if (response.ok && payload?.success && payload.data) setData(payload.data);
        else setFailed(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [leagueId, currentUserId]);

  if (failed) {
    return (
      <div role="alert" className="border border-border bg-card px-4 py-3 text-sm">
        {LOAD_ERROR}
      </div>
    );
  }
  if (!data) {
    return (
      <p
        role="status"
        className="border border-border bg-card px-4 py-6 text-sm text-muted-foreground"
      >
        Loading past seasons…
      </p>
    );
  }
  if (data.seasons.length === 0) {
    return <EmptyState message="No past seasons yet." className="border border-border bg-card" />;
  }
  return (
    <div className="space-y-8">
      {data.seasons.map(({ seasonId, label, result }) => (
        <section key={seasonId} aria-labelledby={`past-season-${seasonId}`} className="space-y-3">
          <h3
            id={`past-season-${seasonId}`}
            className="font-display text-xl font-bold text-foreground"
          >
            {label}
          </h3>
          {result ? (
            <>
              <SeasonPremier champion={result.champion} teams={data.teams} />
              <FinalLadder
                label={label}
                ladder={result.ladder}
                teams={data.teams}
                viewerMemberId={data.viewerMemberId}
              />
              {result.finals.length > 0 ? (
                <FinalsResults seasonId={seasonId} finals={result.finals} teams={data.teams} />
              ) : null}
            </>
          ) : (
            <p className="border border-border bg-card px-4 py-3 text-sm text-foreground">
              Final standings were not recorded.
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

function SeasonPremier({
  champion,
  teams,
}: {
  champion: PastSeasonResult['champion'];
  teams: Teams;
}) {
  const note = CHAMPION_NOTE[champion.outcome];
  if (champion.memberId === null) {
    return <p className="border border-border bg-card px-4 py-3 text-sm text-foreground">{note}</p>;
  }
  return <PremierBanner teamName={teams[champion.memberId].teamName} note={note} />;
}

function FinalLadder({
  label,
  ladder,
  teams,
  viewerMemberId,
}: {
  label: string;
  ladder: PastSeasonResult['ladder'];
  teams: Teams;
  viewerMemberId: string | null;
}) {
  return (
    <div className={tableStyles.frame}>
      <table className={cn(tableStyles.table, 'table-fixed')}>
        <caption className="sr-only">{label}, final ladder</caption>
        <thead>
          <tr className={tableStyles.headRow}>
            <th scope="col" className={cn(tableStyles.th, 'w-10 px-0 pl-3 sm:w-14 sm:pl-4')}>
              #
            </th>
            <th scope="col" className={cn(tableStyles.th, 'px-0')}>
              Team
            </th>
            <th
              scope="col"
              className={cn(tableStyles.th, tableStyles.number, 'w-20 px-2 sm:w-28 sm:px-4')}
            >
              <abbr title="Wins, losses, draws" className="no-underline">
                W–L–D
              </abbr>
            </th>
            <th
              scope="col"
              className={cn(tableStyles.th, tableStyles.number, 'w-24 pl-2 pr-3 sm:w-36 sm:pr-4')}
            >
              Categories
            </th>
          </tr>
        </thead>
        <tbody>
          {ladder.map((row, index) => {
            const team = teams[row.memberId];
            const isYou = row.memberId === viewerMemberId;
            return (
              <tr key={row.memberId} className={cn(tableStyles.row, 'h-12', isYou && 'ground-sun')}>
                <td
                  className={cn(
                    tableStyles.td,
                    'px-0 py-1.5 pl-3 text-base font-bold tabular-nums text-foreground sm:pl-4'
                  )}
                >
                  {index + 1}
                </td>
                <th
                  scope="row"
                  className={cn(tableStyles.td, 'px-0 py-1.5 text-left font-semibold')}
                >
                  <span className="flex min-w-0 items-center gap-2 text-foreground">
                    <TeamMark
                      teamName={team.teamName}
                      logoUrl={team.teamLogoUrl}
                      logoFraming={team.teamLogoFraming}
                      size="sm"
                    />
                    <span className="min-w-0 break-words">
                      {team.teamName}
                      {isYou ? <span className="sr-only"> (your team)</span> : null}
                    </span>
                  </span>
                </th>
                <td
                  className={cn(
                    tableStyles.td,
                    tableStyles.number,
                    'whitespace-nowrap px-2 py-1.5 font-semibold text-foreground sm:px-4'
                  )}
                >
                  {formatRecord(row.wins, row.losses, row.draws)}
                </td>
                <td
                  className={cn(
                    tableStyles.td,
                    tableStyles.number,
                    'whitespace-nowrap py-1.5 pl-2 pr-3 text-foreground sm:pr-4'
                  )}
                >
                  {formatRecord(row.categoryWins, row.categoryLosses, row.categoryDraws)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FinalsResults({
  seasonId,
  finals,
  teams,
}: {
  seasonId: string;
  finals: PastSeasonResult['finals'];
  teams: Teams;
}) {
  const nameOf = (memberId: string | null) =>
    memberId ? teams[memberId].teamName : 'To be confirmed';
  return (
    <div className="space-y-2">
      <h4
        id={`past-finals-${seasonId}`}
        className="font-display text-base font-bold text-foreground"
      >
        Finals
      </h4>
      <ul
        aria-labelledby={`past-finals-${seasonId}`}
        className="divide-y divide-border border border-border bg-card"
      >
        {finals.map((final, index) => {
          const note = final.forfeit
            ? final.forfeit === 'both'
              ? ', both teams lost by forfeit'
              : ', won by forfeit'
            : final.winnerMemberId === null
              ? ', drawn'
              : null;
          return (
            <li key={`${final.round}-${final.bracketKey ?? index}`} className="px-4 py-3 text-sm">
              <p className="text-muted-foreground">
                {FINAL_NAME[final.bracketKey?.split('_')[0] ?? ''] ?? 'Final'}
              </p>
              <p className="break-words text-foreground">
                {final.status === 'FINAL' ? (
                  <>
                    <span className="font-semibold">{nameOf(final.homeMemberId)}</span>{' '}
                    <span className="whitespace-nowrap font-semibold tabular-nums">
                      {final.homeCategoryWins}–{final.awayCategoryWins}
                    </span>{' '}
                    <span className="font-semibold">{nameOf(final.awayMemberId)}</span>
                    {note}
                  </>
                ) : (
                  'Not played'
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
