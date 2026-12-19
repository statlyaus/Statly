import { badgeStyles } from '@/components/ui/controlStyles';

export const formatStatlyZCell = (value: number | null | undefined): string => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
  const rounded = Number(value.toFixed(2));
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  const formatted = Math.abs(normalized).toLocaleString('en-AU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (normalized > 0) return `+${formatted}`;
  if (normalized < 0) return `-${formatted}`;
  return formatted;
};

export const getValueColor = (value: number | null | undefined, averageValue: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || averageValue === null) {
    return 'text-muted-foreground';
  }
  if (value >= averageValue + 0.35) return 'text-success font-semibold';
  if (value >= averageValue - 0.35) return 'text-foreground';
  return 'text-warning-text';
};

export const getValueIndicator = (
  value: number | null | undefined,
  averageValue: number | null
): { symbol: '▲' | '▼'; label: string } | null => {
  if (typeof value !== 'number' || !Number.isFinite(value) || averageValue === null) return null;
  if (value >= averageValue + 0.35) return { symbol: '▲', label: 'Above average' };
  if (value < averageValue - 0.35) return { symbol: '▼', label: 'Below average' };
  return null;
};

export const formatVenue = (venue: string | undefined): string => {
  const value = venue?.trim();
  return value ? value : 'Venue unavailable';
};

export const formatRound = (round: number | undefined): string => {
  return typeof round === 'number' && Number.isFinite(round) && round > 0 ? String(round) : 'TBC';
};

export const formatNumberCell = (value: number | undefined): string => {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '—';
};

export const getResultBadge = (result: string | undefined) => {
  switch (result) {
    case 'W':
      return <span className={badgeStyles({ tone: 'win', size: 'sm' })}>W</span>;
    case 'L':
      return <span className={badgeStyles({ tone: 'loss', size: 'sm' })}>L</span>;
    case 'D':
      return <span className={badgeStyles({ tone: 'draw', size: 'sm' })}>D</span>;
    default:
      return <span className={badgeStyles({ tone: 'muted', size: 'sm' })}>-</span>;
  }
};
