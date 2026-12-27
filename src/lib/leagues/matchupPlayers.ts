/** Wording about a matchup's players that the website and the app share. */

interface LineupPlayer {
  slot: string;
  game?: { state: string };
}

/**
 * How many of a team's counting players are on the field or still to come: "2 playing now, 3 still to
 * play". Null when the round's AFL games are not known.
 */
export function playersLeftLine(players: readonly LineupPlayer[]): string | null {
  const games = players.flatMap(({ slot, game }) =>
    slot !== 'INTERCHANGE' && game ? [game.state] : []
  );
  if (games.length === 0) return null;
  const playing = games.filter((state) => state === 'IN_PROGRESS').length;
  const toCome = games.filter((state) => state === 'SCHEDULED').length;
  if (!playing && !toCome) return 'no players left';
  return [playing ? `${playing} playing now` : null, toCome ? `${toCome} still to play` : null]
    .filter(Boolean)
    .join(', ');
}

/** An automatic substitution, from the side of one of its two players. */
export interface PlayerAutosub {
  /** He came in, or he went out. */
  came: 'IN' | 'OUT';
  otherPlayerName: string;
}

export function autosubLine({ came, otherPlayerName }: PlayerAutosub): string {
  return came === 'IN'
    ? `Came in for ${otherPlayerName}`
    : `Did not play, ${otherPlayerName} came in`;
}
