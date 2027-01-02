import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { TeamMark, type ScoreTeam } from '@/components/scores/MatchupScore';
import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { CategorySplit } from './standings/CategorySplit';
import { LiveTag } from './standings/LiveTag';
import { type RoundFixture } from './standings/roundFixtures';
import { matchCentreHref } from './standings/standingsFormat';

/** The viewer's game this round, or next round, on the league header. Opens it in the Match Centre. */
export function LeagueHeaderMatchup({
  fixture: { game, opponent },
  you,
  leagueId,
}: {
  fixture: RoundFixture;
  you: ScoreTeam;
  leagueId: string;
}): React.JSX.Element {
  const hasScore = game.status !== 'SCHEDULED';
  const them: ScoreTeam = {
    teamName: opponent.teamName,
    logoUrl: opponent.teamLogoUrl,
    logoFraming: opponent.teamLogoFraming,
  };
  return (
    <Link
      href={matchCentreHref(leagueId, game.round, game.matchupId)}
      className={cn(
        'ground-white group block w-full shrink-0 rounded-cut-float px-4 py-3 md:w-[27.5rem] md:px-5 md:py-4',
        focusInset
      )}
    >
      <span className="flex items-center justify-between gap-3 text-sm font-bold">
        Round {game.round}
        {game.status === 'LIVE' ? <LiveTag /> : null}
      </span>
      <span className="my-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-center md:mb-4">
        <MatchupTeam {...you} />
        {hasScore ? (
          <span className="flex items-center gap-2 font-display text-4xl font-black leading-none tracking-[-0.04em] tabular-nums md:text-[3.25rem]">
            <Score value={game.categoriesFor} other={game.categoriesAgainst} />
            <span className="text-2xl font-normal text-muted-foreground">–</span>
            <Score value={game.categoriesAgainst} other={game.categoriesFor} />
          </span>
        ) : (
          <span className="px-4 text-lg font-bold text-muted-foreground">v</span>
        )}
        <MatchupTeam {...them} />
      </span>
      {hasScore ? <CategorySplit game={game} className="h-2" /> : null}
      <span className="mt-3 flex items-center justify-end gap-1 text-[0.8125rem] font-semibold text-primary group-hover:underline max-md:hidden">
        Open matchup
        <ArrowRight aria-hidden="true" className="size-4" />
      </span>
    </Link>
  );
}

function MatchupTeam(team: ScoreTeam): React.JSX.Element {
  return (
    <span className="flex min-w-0 flex-col items-center gap-2">
      <TeamMark {...team} size="lg" />
      <span className="max-w-full text-[0.8125rem] font-semibold leading-tight wrap-anywhere">
        {team.teamName}
      </span>
    </span>
  );
}

/** The side behind is muted. */
export function Score({ value, other }: { value: number; other: number }): React.JSX.Element {
  return <span className={cn(value < other && 'text-muted-foreground')}>{value}</span>;
}
