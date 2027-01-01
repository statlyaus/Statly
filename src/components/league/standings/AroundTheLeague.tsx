import Link from 'next/link';

import { TeamMark } from '@/components/scores/MatchupScore';
import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { Score } from '../LeagueHeaderMatchup';
import { CategorySplit } from './CategorySplit';
import { LiveTag } from './LiveTag';
import { type RoundFixture } from './roundFixtures';
import { matchCentreHref } from './standingsFormat';

/** The round's other games beside the ladder: live scores, or who plays who next. */
export function AroundTheLeague({
  fixtures,
  round,
  isLive,
  leagueId,
}: {
  fixtures: readonly RoundFixture[];
  round: number;
  isLive: boolean;
  leagueId: string;
}): React.JSX.Element {
  return (
    <section
      aria-labelledby="around-the-league-heading"
      className="overflow-hidden rounded-cut-float border border-border bg-card"
    >
      <header className="flex min-h-12 items-center justify-between gap-3 px-5">
        <h3 id="around-the-league-heading" className="heading-card text-foreground">
          Around the league
        </h3>
        {isLive ? (
          <LiveTag />
        ) : (
          <span className="text-[0.8125rem] font-semibold text-muted-foreground">
            Round {round}
          </span>
        )}
      </header>
      <ul>
        {fixtures.map(({ team, opponent, game }) => (
          <li key={team.memberId} className="border-t border-border">
            <Link
              href={matchCentreHref(leagueId, game.round, game.matchupId)}
              className={cn('block px-5 pb-4 pt-3.5 hover:bg-muted/50', focusInset)}
            >
              <span className="grid grid-cols-[2rem_1fr_auto_1fr_2rem] items-center gap-1 text-center">
                <TeamMark
                  teamName={team.teamName}
                  logoUrl={team.teamLogoUrl}
                  logoFraming={team.teamLogoFraming}
                  size="list"
                />
                {game.status !== 'SCHEDULED' ? (
                  <span className="contents font-display text-[1.75rem] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
                    <Score value={game.categoriesFor} other={game.categoriesAgainst} />
                    <span className="text-base font-normal text-muted-foreground">–</span>
                    <Score value={game.categoriesAgainst} other={game.categoriesFor} />
                  </span>
                ) : (
                  <span className="col-span-3 text-sm font-semibold text-muted-foreground">v</span>
                )}
                <TeamMark
                  teamName={opponent.teamName}
                  logoUrl={opponent.teamLogoUrl}
                  logoFraming={opponent.teamLogoFraming}
                  size="list"
                />
              </span>
              <span className="mt-2 flex justify-between gap-4 text-xs text-muted-foreground">
                <span className="wrap-anywhere">{team.teamName}</span>
                <span className="text-right wrap-anywhere">{opponent.teamName}</span>
              </span>
              {game.status !== 'SCHEDULED' ? (
                <CategorySplit game={game} className="mt-2.5" />
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
