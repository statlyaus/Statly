import { isDoubleForfeit } from '@/lib/leagues/forfeit';

import { drawnFinalWinner } from './finalsProgression';

/** Shown for a member row that no longer exists. */
export const FALLBACK_TEAM_NAME = 'Former team';

/** Who won a season and how it was decided, or why no one is named. */
export type SeasonChampion =
  | {
      outcome: 'GRAND_FINAL_WINNER' | 'HIGHER_SEED' | 'GRAND_FINAL_FORFEITED' | 'LADDER_LEADER';
      memberId: string;
    }
  | { outcome: 'GRAND_FINAL_DRAWN' | 'GRAND_FINAL_NOT_PLAYED'; memberId: null };

export type GrandFinalMatchup = Parameters<typeof isDoubleForfeit>[0];

/** A finished Grand Final with no winner, drawn or forfeited by both: only its seeds name a champion. */
export function isDrawnGrandFinal(grandFinal: GrandFinalMatchup | null): boolean {
  return grandFinal?.status === 'FINAL' && grandFinal.winnerMemberId === null;
}

/**
 * The champion of a season with a finals series. A drawn Grand Final goes to the higher seed by the
 * rule that advances every other drawn final (owner decision 2026-12-22); the stored matchup keeps no
 * winner. One that both teams forfeited goes the same way, except that a finalist still in the league
 * goes ahead of one in `departedMemberIds` (departedFinalists.ts). `seeds` are the frozen ones, best
 * first, never the current ladder.
 */
export function resolveGrandFinalChampion(
  grandFinal: GrandFinalMatchup | null,
  seeds: readonly string[] | null,
  departedMemberIds: readonly string[] = []
): SeasonChampion {
  if (grandFinal?.status !== 'FINAL' || !grandFinal.homeMemberId || !grandFinal.awayMemberId) {
    return { outcome: 'GRAND_FINAL_NOT_PLAYED', memberId: null };
  }
  const { homeMemberId, awayMemberId, winnerMemberId } = grandFinal;
  if (winnerMemberId) return { outcome: 'GRAND_FINAL_WINNER', memberId: winnerMemberId };

  const seedByMemberId = new Map((seeds ?? []).map((memberId, index) => [memberId, index + 1]));
  const memberId = drawnFinalWinner(
    { homeMemberId, awayMemberId, departedMemberIds },
    seedByMemberId
  );
  if (!memberId) return { outcome: 'GRAND_FINAL_DRAWN', memberId: null };
  return {
    outcome: isDoubleForfeit(grandFinal) ? 'GRAND_FINAL_FORFEITED' : 'HIGHER_SEED',
    memberId,
  };
}
