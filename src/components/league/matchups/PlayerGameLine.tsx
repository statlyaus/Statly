import { ClubSquare } from '@/components/ui/ClubSquare';
import { formatLeagueTime } from '@/lib/leagueTime';
import { getTeamAbbreviation } from '@/lib/teamLogos';

import type { MatchupPlayerGame } from './matchupTypes';

type PlayedGame = Exclude<MatchupPlayerGame, { state: 'BYE' }>;

function resultText({ points, opponentPoints }: PlayedGame): string {
  if (points === null || opponentPoints === null) return 'Full time';
  const result = points > opponentPoints ? 'Won' : points < opponentPoints ? 'Lost' : 'Drew';
  return `${result} ${points}–${opponentPoints}`;
}

function gameText(game: PlayedGame, timeZone?: string): string {
  if (game.state === 'FINAL') return resultText(game);
  if (game.state === 'ABANDONED') return 'Abandoned';
  if (game.state === 'RESULT_PENDING') return 'Full time';
  return game.startsAt ? formatLeagueTime(game.startsAt, timeZone, 'day') : 'Time to come';
}

/** A lineup player's club, opponent, and how that game stands. */
export function PlayerGameLine({
  club,
  game,
  timeZone,
}: {
  club?: string;
  game?: MatchupPlayerGame;
  timeZone?: string;
}) {
  if (!club) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-1 text-xs @min-[72rem]:flex-nowrap @min-[72rem]:whitespace-nowrap text-muted-foreground">
      <ClubSquare club={club} />
      {game?.state === 'BYE' ? <span>· Bye</span> : null}
      {game && game.state !== 'BYE' ? (
        <>
          <span>
            v{' '}
            <abbr title={game.opponent} className="no-underline">
              {getTeamAbbreviation(game.opponent)}
            </abbr>
          </span>
          <span aria-hidden="true">·</span>
          {game.state === 'IN_PROGRESS' ? (
            <span data-status="live" className="font-semibold text-destructive-text">
              Playing
            </span>
          ) : (
            <span>{gameText(game, timeZone)}</span>
          )}
        </>
      ) : null}
    </span>
  );
}
