export type StatTier = 'standout' | 'typical' | 'weak';

/**
 * How a stat compares with the league, from its Z-score. Only the two ends are marked, about one
 * player in six at each, so a marked number is worth noticing. The type does it: no colour, box or
 * icon goes with a number.
 */
export function statTierFor(zScore: number): StatTier {
  if (zScore >= 1) return 'standout';
  return zScore < -1 ? 'weak' : 'typical';
}

/** The look of each tier, shared by the table's numbers and the key above it. */
export const STAT_TIER_STYLES: Record<StatTier, string> = {
  standout: 'font-bold text-foreground',
  typical: 'text-foreground',
  weak: 'text-muted-foreground',
};

/** What a screen reader hears after the number. Better, not higher: some leagues reward fewer turnovers. */
export const STAT_TIER_LABELS: Record<StatTier, string | null> = {
  standout: 'far better than average',
  typical: null,
  weak: 'far worse than average',
};
