import type { AflDraftTradeOutcomeMetricCheck } from '@/types/aflDraftTradeOutcomes';

import { formatDate, formatMetricValue, statusClass, statusLabel } from './outcomesExplorerModel';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { cn } from '@/lib/utils';

/** One metric's recorded and observed values, its check status and the evidence used. */
export function OutcomeMetricCheck({
  check,
  unit,
}: {
  check: AflDraftTradeOutcomeMetricCheck;
  unit: string;
}) {
  return (
    <article className="rounded-lg border border-border bg-background p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm font-semibold text-foreground">{check.metric.replaceAll('_', ' ')}</p>
        <span
          className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass[check.status]}`}
        >
          {statusLabel[check.status]}
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Recorded</dt>
          <dd className="mt-1 font-semibold tabular-nums text-foreground">
            {formatMetricValue(check.recordedValue, unit)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">Observed</dt>
          <dd className="mt-1 font-semibold tabular-nums text-foreground">
            {formatMetricValue(check.observedValue, unit)}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{check.message}</p>
      {check.scopeLabel ? (
        <p className="mt-2 text-xs leading-5 text-muted-foreground">
          <span className="font-semibold text-foreground">Scope:</span> {check.scopeLabel}
        </p>
      ) : null}
      {check.delta !== null && check.status === 'different' ? (
        <p className="mt-2 text-xs font-semibold tabular-nums text-destructive-text">
          Difference: {check.delta > 0 ? '+' : ''}
          {check.delta.toLocaleString('en-AU')} {unit}
        </p>
      ) : null}
      {check.coverageRatio !== null && check.coverageRatio < 1 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Coverage: {(check.coverageRatio * 100).toFixed(0)}%
        </p>
      ) : null}
      {check.effectiveThrough ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Checked through{' '}
          <time dateTime={check.effectiveThrough}>{formatDate(check.effectiveThrough)}</time>
        </p>
      ) : null}
      {check.sources.length > 0 ? (
        <details className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <summary className={cn(disclosureSummary, 'font-semibold text-foreground')}>
            Evidence used ({check.sources.length})
          </summary>
          <ul className="space-y-2 pb-1">
            {check.sources.map((source) => (
              <li key={`${source.role}-${source.artifactId}`}>
                <span className="font-semibold capitalize text-foreground">{source.role}:</span>{' '}
                {source.locator}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </article>
  );
}
