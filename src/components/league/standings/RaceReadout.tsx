import {
  describeResult,
  formatRecord,
  type StandingsData,
  type StandingsTeam,
} from './standingsFormat';
import { describeChance, describeFinish } from './raceFormat';

/** One line about the selected team: record, finals chance, likely finish and next game. */
export function RaceReadout({
  team,
  data,
  teamsById,
}: {
  team: StandingsTeam;
  data: StandingsData;
  teamsById: ReadonlyMap<string, StandingsTeam>;
}): React.JSX.Element {
  const chance = describeChance(team.finals);
  const finish = describeFinish(team.finals);

  const upcoming = team.upcoming;
  const opponent = upcoming?.opponentId ? teamsById.get(upcoming.opponentId) : null;
  const liveResult =
    upcoming?.status === 'LIVE'
      ? team.results.find((result) => result.round === upcoming.round)
      : undefined;
  const nextGame = liveResult
    ? `round ${upcoming!.round}: ${describeResult(liveResult, opponent?.teamName ?? null)}`
    : upcoming && opponent
      ? `next v ${opponent.teamName}`
      : null;

  return (
    <>
      <span className="font-semibold">
        {team.rank}. {team.teamName}
        {team.memberId === data.viewerMemberId ? ' (you)' : ''}
      </span>
      {' · '}
      {formatRecord(team.wins, team.losses, team.draws)}
      {chance ? (
        <>
          {' · '}
          <span className="font-semibold">{chance}</span>
        </>
      ) : null}
      {finish ? ` · ${finish}` : ''}
      {nextGame ? ` · ${nextGame}` : ''}
    </>
  );
}
