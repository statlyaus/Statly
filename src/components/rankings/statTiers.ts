interface StatTier {
  /** Lowest Z-score in the tier. */
  min: number;
  label: string;
  className: string;
  legendClassName?: string;
}

/**
 * Strength against the league average, strongest first: the table's cells and the page's legend.
 * Better than average is bold, so the tiers do not rest on colour alone.
 */
export const STAT_TIERS: readonly StatTier[] = [
  { min: 2, label: 'Elite', className: 'bg-success font-bold text-background' },
  { min: 1, label: 'Excellent', className: 'bg-success-soft font-bold text-success' },
  {
    min: 0.5,
    label: 'Above average',
    className: 'bg-secondary font-bold text-secondary-foreground',
  },
  {
    min: -0.5,
    label: 'Average',
    className: 'bg-muted font-medium text-foreground',
    // The legend panel is bg-muted too, so the chip needs an edge to show there.
    legendClassName: 'border border-border bg-card font-medium text-muted-foreground',
  },
  { min: -1, label: 'Below average', className: 'bg-warning-soft font-medium text-warning-text' },
  {
    min: -Infinity,
    label: 'Poor',
    className: 'border border-foreground bg-card font-medium text-foreground',
  },
];

export function statTierFor(zScore: number): StatTier {
  return STAT_TIERS.find((tier) => zScore >= tier.min) ?? STAT_TIERS[STAT_TIERS.length - 1];
}
