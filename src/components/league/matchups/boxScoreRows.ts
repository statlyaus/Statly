import type { MatchupPlayerContribution } from './matchupTypes';

const SLOT_LABELS: Record<string, string> = { INTERCHANGE: 'INT', BENCH: 'BN' };

export const slotLabel = (slot: string): string => SLOT_LABELS[slot] ?? slot;

/** The row of a player whose game is on. Opaque, because the table's pinned cells sit over the
 * numbers; paler than a changed number's fill. */
export const PLAYING_GROUND = 'bg-[color-mix(in_oklab,var(--accent)_40%,var(--card))]';

export interface BoxScoreRow {
  slot: string;
  /** Null keeps the row level with the other team's player in the same position. */
  player: MatchupPlayerContribution | null;
}

/** A team's rows, with an empty row wherever only the other team has a player in the position. */
export function levelRows(
  players: readonly MatchupPlayerContribution[],
  opponents: readonly MatchupPlayerContribution[]
): BoxScoreRow[] {
  const slots = [...new Set([...players, ...opponents].map((player) => player.slot))];
  const order = ['DEF', 'MID', 'RUC', 'FWD', 'UTIL', 'INTERCHANGE', 'BENCH'];
  slots.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return slots.flatMap((slot) => {
    const own = players.filter((player) => player.slot === slot);
    const length = Math.max(own.length, opponents.filter((player) => player.slot === slot).length);
    return Array.from({ length }, (_, index) => ({ slot, player: own[index] ?? null }));
  });
}
