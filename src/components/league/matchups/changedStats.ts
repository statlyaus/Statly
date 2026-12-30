import type { MatchupReadModel } from './matchupTypes';

export const NO_CHANGES: ReadonlySet<string> = new Set();

/** One number on the page: a player's stat, or a team's total (`home` or `away`). */
export function statKey(owner: string, category: string): string {
  return `${owner}:${category}`;
}

function statsOf(model: MatchupReadModel): Map<string, number | null> {
  const stats = new Map<string, number | null>();
  for (const matchup of model.matchups) {
    for (const row of matchup.categoryRows ?? []) {
      stats.set(statKey('home', row.category), row.homeValue);
      stats.set(statKey('away', row.category), row.awayValue);
    }
    for (const player of [
      ...(matchup.homeMember?.players ?? []),
      ...(matchup.awayMember?.players ?? []),
    ]) {
      for (const { category, value } of player.categories) {
        stats.set(statKey(player.playerId, category), player.hasStats === false ? null : value);
      }
    }
  }
  return stats;
}

/**
 * The numbers a refresh changed, a first number included: without live stats, a player's whole line
 * arrives after the siren. A different round or matchup is a new page, not a change.
 */
export function changedStats(
  before: MatchupReadModel | null,
  after: MatchupReadModel
): ReadonlySet<string> {
  if (!before || before.round !== after.round) return NO_CHANGES;
  if (before.matchups[0]?.id !== after.matchups[0]?.id) return NO_CHANGES;
  const old = statsOf(before);
  const changed = new Set<string>();
  for (const [key, value] of statsOf(after)) {
    if (value !== null && old.has(key) && old.get(key) !== value) changed.add(key);
  }
  return changed;
}
