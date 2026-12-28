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

const matchDateFormatter = new Intl.DateTimeFormat('en-AU', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Australia/Melbourne',
});

export const formatMatchDate = (iso: string): string => matchDateFormatter.format(new Date(iso));

export const formatRound = (round: number | undefined): string => {
  return typeof round === 'number' && Number.isFinite(round) && round > 0 ? String(round) : 'TBC';
};

export const formatNumberCell = (value: number | undefined): string => {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '—';
};
