import Link from 'next/link';

import { buttonStyles } from '@/components/ui/controlStyles';
import type { AflDraftTradeOutcomeListResponse } from '@/types/aflDraftTradeOutcomes';

import { statusLabel, type OutcomeQuery } from './outcomesExplorerModel';

/** The GET filter form: search, club, year, metric and check status. */
export function OutcomeFilterForm({
  query,
  metricDefinitions,
}: {
  query: OutcomeQuery;
  metricDefinitions: AflDraftTradeOutcomeListResponse['metricDefinitions'];
}) {
  return (
    <form
      action="/draft/outcomes"
      method="get"
      className="mt-6 grid gap-4 rounded-xl border border-border bg-background p-4 sm:grid-cols-2 lg:grid-cols-6"
      aria-label="Filter AFL Draft and Trade outcomes"
    >
      <label className="text-sm font-medium text-foreground">
        Player or event
        <input
          name="q"
          type="search"
          enterKeyHint="search"
          defaultValue={query.q}
          maxLength={160}
          className="mt-2 min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          placeholder="Search player"
        />
      </label>
      <label className="text-sm font-medium text-foreground">
        Club
        <input
          name="club"
          defaultValue={query.club}
          maxLength={160}
          className="mt-2 min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          placeholder="Any AFL club"
        />
      </label>
      <label className="text-sm font-medium text-foreground">
        Year
        <input
          name="year"
          type="number"
          inputMode="numeric"
          min={1897}
          max={2200}
          defaultValue={query.year ?? ''}
          className="mt-2 min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </label>
      <label className="text-sm font-medium text-foreground">
        Metric
        <select
          name="metric"
          defaultValue={query.metric ?? ''}
          className="mt-2 min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">All metrics</option>
          {metricDefinitions.map((definition) => (
            <option key={definition.metric} value={definition.metric}>
              {definition.label}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium text-foreground">
        Check status
        <select
          name="status"
          defaultValue={query.status ?? ''}
          className="mt-2 min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">All statuses</option>
          {Object.entries(statusLabel).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-end gap-2">
        <button type="submit" className={buttonStyles({ variant: 'primary', className: 'flex-1' })}>
          Apply filters
        </button>
        <Link href="/draft/outcomes" className={buttonStyles()}>
          Clear
        </Link>
      </div>
    </form>
  );
}
