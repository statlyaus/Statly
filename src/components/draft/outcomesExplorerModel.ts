import type {
  AflDraftTradeOutcomeCheckStatus,
  AflDraftTradeOutcomeMetric,
} from '@/types/aflDraftTradeOutcomes';

export type OutcomeQuery = {
  year: number | null;
  club: string;
  q: string;
  metric: AflDraftTradeOutcomeMetric | null;
  status: AflDraftTradeOutcomeCheckStatus | null;
  cursor: string | null;
};

export const statusLabel: Record<AflDraftTradeOutcomeCheckStatus, string> = {
  matched: 'Matches source',
  different: 'Difference found',
  recorded_only: 'Recorded only',
  source_only: 'Observed only',
  partial: 'Partial coverage',
  unavailable: 'Not checked',
};

export const statusClass: Record<AflDraftTradeOutcomeCheckStatus, string> = {
  matched: 'border-primary/30 bg-primary/10 text-foreground',
  different: 'border-destructive/30 bg-destructive/10 text-destructive-text',
  recorded_only: 'border-border bg-muted text-foreground',
  source_only: 'border-border bg-muted text-foreground',
  partial: 'border-border bg-muted text-foreground',
  unavailable: 'border-border bg-background text-muted-foreground',
};

export function formatMetricValue(value: number | null, unit: string): string {
  if (value === null) return 'Not available';
  return `${value.toLocaleString('en-AU')} ${unit}`;
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-AU', {
    dateStyle: 'medium',
    timeZone: 'Australia/Melbourne',
  }).format(new Date(value));
}

export function nextPageHref(query: OutcomeQuery, cursor: string): string {
  const params = new URLSearchParams();
  if (query.year !== null) params.set('year', String(query.year));
  if (query.club) params.set('club', query.club);
  if (query.q) params.set('q', query.q);
  if (query.metric) params.set('metric', query.metric);
  if (query.status) params.set('status', query.status);
  params.set('cursor', cursor);
  return `/draft/outcomes?${params.toString()}`;
}
