import {
  ArrowDown,
  Flame,
  Minus,
  Star,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

interface StatTier {
  /** Lowest Z-score in the tier. */
  min: number;
  label: string;
  range: string;
  Icon: LucideIcon;
  className: string;
  legendClassName?: string;
}

/** Strength against the league average, strongest first: the table's cells and the page's legend. */
export const STAT_TIERS: readonly StatTier[] = [
  {
    min: 2,
    label: 'Elite',
    range: 'Z ≥ 2.0',
    Icon: Flame,
    className: 'bg-success text-background',
  },
  {
    min: 1,
    label: 'Excellent',
    range: 'Z ≥ 1.0',
    Icon: Star,
    className: 'bg-success-soft text-success',
  },
  {
    min: 0.5,
    label: 'Above average',
    range: 'Z ≥ 0.5',
    Icon: TrendingUp,
    className: 'bg-secondary text-secondary-foreground',
  },
  {
    min: -0.5,
    label: 'Average',
    range: 'Z ≥ -0.5',
    Icon: Minus,
    className: 'bg-muted text-foreground',
    // The legend panel is bg-muted too, so the chip needs an edge to show there.
    legendClassName: 'border border-border bg-card text-muted-foreground',
  },
  {
    min: -1,
    label: 'Below average',
    range: 'Z ≥ -1.0',
    Icon: TrendingDown,
    className: 'bg-warning-soft text-warning-text',
  },
  {
    min: -Infinity,
    label: 'Poor',
    range: 'Z < -1.0',
    Icon: ArrowDown,
    className: 'border border-foreground bg-card text-foreground',
  },
];

export function statTierFor(zScore: number): StatTier {
  return STAT_TIERS.find((tier) => zScore >= tier.min) ?? STAT_TIERS[STAT_TIERS.length - 1];
}
