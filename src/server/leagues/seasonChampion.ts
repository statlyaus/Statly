import { drawnFinalWinner } from './finalsProgression';

/** Shown for a member row that no longer exists. */
export const FALLBACK_TEAM_NAME = 'Former team';

/** Who won a season and how it was decided, or why no one is named. */
export type SeasonChampion =
  | { outcome: 'GRAND_FINAL_WINNER' | 'HIGHER_SEED' | 'LADDER_LEADER'; memberId: string }
  | { outcome: 'GRAND_FINAL_DRAWN' | 'GRAND_FINAL_NOT_PLAYED'; memberId: null };

export interface GrandFinalMatchup {
  status: string;
  homeMemberId: string | null;
  awayMemberId: string | null;
  winnerMemberId: string | null;
}

/** A finished Grand Final that ended level: only its seeds can name a champion. */
export function isDrawnGrandFinal(grandFinal: GrandFinalMatchup | null): boolean {
  return grandFinal?.status === 'FINAL' && grandFinal.winnerMemberId === null;
}

/**
 * The champion of a season with a finals series. A drawn Grand Final goes to the higher seed by the
 * rule that advances every other drawn final (owner decision 2026-12-22); the stored matchup keeps no
 * winner. `seeds` are the frozen ones, best first, never the current ladder.
 */
export function resolveGrandFinalChampion(
  grandFinal: GrandFinalMatchup | null,
  seeds: readonly string[] | null
): SeasonChampion {
  if (grandFinal?.status !== 'FINAL' || !grandFinal.homeMemberId || !grandFinal.awayMemberId) {
    return { outcome: 'GRAND_FINAL_NOT_PLAYED', memberId: null };
  }
  const { homeMemberId, awayMemberId, winnerMemberId } = grandFinal;
  if (winnerMemberId) return { outcome: 'GRAND_FINAL_WINNER', memberId: winnerMemberId };

  const seedByMemberId = new Map((seeds ?? []).map((memberId, index) => [memberId, index + 1]));
  const higherSeed = drawnFinalWinner({ homeMemberId, awayMemberId }, seedByMemberId);
  return higherSeed
    ? { outcome: 'HIGHER_SEED', memberId: higherSeed }
    : { outcome: 'GRAND_FINAL_DRAWN', memberId: null };
}
