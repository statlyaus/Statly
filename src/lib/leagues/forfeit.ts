/**
 * A fantasy team with no players forfeits its matchup, and so does a finalist that has left the league
 * (docs/product/league-competition-rules.md).
 * Shared by scoring and the screens, so it holds no server code.
 */

/** Which side of a matchup forfeited. */
export type ForfeitSide = 'home' | 'away' | 'both';

export function readForfeit(value: unknown): ForfeitSide | undefined {
  return value === 'home' || value === 'away' || value === 'both' ? value : undefined;
}

/** The forfeit marked on a team's stored category rows (every row carries it), or none. */
export function readStoredForfeit(categoriesJson: unknown): ForfeitSide | undefined {
  const [row] = Array.isArray(categoriesJson) ? (categoriesJson as unknown[]) : [];
  return row && typeof row === 'object'
    ? readForfeit((row as Record<string, unknown>).forfeit)
    : undefined;
}

/** The same forfeit from the away team's point of view. */
export function mirrorForfeit(forfeit: ForfeitSide): ForfeitSide {
  if (forfeit === 'both') return 'both';
  return forfeit === 'home' ? 'away' : 'home';
}

/**
 * A final matchup both teams forfeited, told from its totals alone: every category of a played one is
 * won or drawn by someone, so only a double forfeit has none of either. It has no winner, but it is a
 * loss for both teams and not a draw.
 */
export function isDoubleForfeit(matchup: {
  status: string;
  homeMemberId: string | null;
  awayMemberId: string | null;
  winnerMemberId: string | null;
  homeCategoryWins: number;
  awayCategoryWins: number;
  drawnCategories: number;
}): boolean {
  return (
    matchup.status === 'FINAL' &&
    matchup.homeMemberId !== null &&
    matchup.awayMemberId !== null &&
    matchup.winnerMemberId === null &&
    matchup.homeCategoryWins + matchup.awayCategoryWins + matchup.drawnCategories === 0
  );
}

/** The result line for one of the two teams' managers. */
export function viewerForfeitLine(forfeit: ForfeitSide, viewerSide: 'home' | 'away'): string {
  if (forfeit === 'both') return 'Both teams lost by forfeit';
  return forfeit === viewerSide
    ? 'You lost by forfeit: your team had no players'
    : 'You won by forfeit';
}
