import Link from 'next/link';

import { ResultChip } from '@/components/scores/MatchupScore';
import { RowChevron } from '@/components/ui/RowChevron';

import {
  describeResult,
  matchCentreHref,
  RESULT_TO_CHIP,
  type StandingsData,
  type StandingsTeam,
} from './standingsFormat';

/** A team's highest and lowest rank, roster link and round-by-round results. */
export function StandingsTeamDetail({
  team,
  data,
  leagueId,
  teamsById,
}: {
  team: StandingsTeam;
  data: StandingsData;
  leagueId: string;
  teamsById: ReadonlyMap<string, StandingsTeam>;
}) {
  const isYou = team.memberId === data.viewerMemberId;
  return (
    <div className="sticky left-0 w-[min(100%,calc(100vw-4rem))] px-4 py-3 max-md:w-full">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {team.bestRank !== null
            ? `Highest ${ordinal(team.bestRank)} · lowest ${ordinal(team.worstRank ?? team.bestRank)} this season`
            : 'No completed rounds yet'}
        </p>
        <Link
          href={`/leagues/${encodeURIComponent(leagueId)}/teams/${encodeURIComponent(team.memberId)}`}
          className="text-xs font-semibold text-foreground underline underline-offset-4 max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:text-sm hover:no-underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
        >
          View {team.teamName} roster
        </Link>
      </div>
      {/* Rounds run down each column, not across, so the season reads in order (Apple,
          Collections: text belongs in a list). */}
      <ol className="mt-2 gap-x-1.5 max-md:divide-y max-md:divide-border md:columns-2 lg:columns-3">
        {team.results.map((result) => {
          const opponent = result.opponentId ? teamsById.get(result.opponentId) : null;
          const text = describeResult(result, opponent?.teamName ?? null);
          const involvesYou =
            isYou || (result.opponentId !== null && result.opponentId === data.viewerMemberId);
          const body = (
            <>
              <span className="w-8 shrink-0 text-xs font-semibold text-muted-foreground">
                R{result.round}
              </span>
              {result.result ? (
                <ResultChip result={RESULT_TO_CHIP[result.result]} className="size-5 shrink-0" />
              ) : (
                <span className="size-5 shrink-0" />
              )}
              <span className="min-w-0 break-words py-1 text-sm text-foreground first-letter:uppercase">
                {text}
              </span>
            </>
          );
          return (
            <li
              key={`${result.round}-${result.phase}`}
              className="mb-1.5 break-inside-avoid max-md:mb-0"
            >
              {involvesYou && result.status !== 'BYE' && result.status !== 'SCHEDULED' ? (
                <Link
                  href={matchCentreHref(leagueId, result.round)}
                  className="flex min-h-9 items-center gap-2 rounded-md border border-border bg-card px-2 max-md:min-h-11 max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:px-0 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
                >
                  {body}
                  <span className="sr-only">, open in Match Centre</span>
                  <RowChevron className="ml-auto" />
                </Link>
              ) : (
                <span className="flex min-h-9 items-center gap-2 rounded-md border border-border bg-card px-2 max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:px-0">
                  {body}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ordinal(value: number): string {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  return `${value}${['th', 'st', 'nd', 'rd'][value % 10] ?? 'th'}`;
}
