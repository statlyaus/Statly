import type { AflDraftTradeOutcomeListResponse } from '@/types/aflDraftTradeOutcomes';

import { formatDate } from './outcomesExplorerModel';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { cn } from '@/lib/utils';

type Consistency = AflDraftTradeOutcomeListResponse['consistency'];

/** The active factual release: its ids, freshness, warnings and coverage. */
export function OutcomeReleaseDetails({
  consistency,
  release,
}: {
  consistency: Consistency;
  release: NonNullable<Consistency['release']>;
}) {
  return (
    <section
      aria-labelledby="active-outcome-release-heading"
      className="rounded-xl border border-border bg-background p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="active-outcome-release-heading" className="text-base font-semibold">
            Exact factual release
          </h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Published {formatDate(release.publishedAt)} · effective through{' '}
            {formatDate(release.effectiveThrough)}
          </p>
        </div>
        <span className="rounded-full border border-border bg-muted px-3 py-1 text-xs font-semibold text-foreground">
          {consistency.freshness === 'current'
            ? 'Current'
            : consistency.freshness === 'stale'
              ? 'Stale'
              : 'Withdrawn'}
        </span>
      </div>
      <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt className="font-semibold text-foreground">Release ID</dt>
          <dd className="mt-1 break-all font-mono text-muted-foreground">{release.releaseId}</dd>
        </div>
        <div>
          <dt className="font-semibold text-foreground">Archive dataset</dt>
          <dd className="mt-1 break-all font-mono text-muted-foreground">
            {release.archiveDatasetId}
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-foreground">Metric registry</dt>
          <dd className="mt-1 break-all font-mono text-muted-foreground">
            {release.metricRegistryVersion}
          </dd>
        </div>
      </dl>
      {consistency.warnings.length > 0 ? (
        <div className="mt-4 space-y-2" aria-label="Release warnings">
          {consistency.warnings.map((warning) => (
            <p
              key={warning.code}
              role={warning.severity === 'critical' ? 'alert' : 'status'}
              className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground"
            >
              <span className="font-semibold capitalize">{warning.severity}:</span>{' '}
              {warning.message}
            </p>
          ))}
        </div>
      ) : null}
      {consistency.supportedScope.length > 0 || consistency.excludedScope.length > 0 ? (
        <details className="mt-4 border-t border-border pt-2 text-sm">
          <summary className={cn(disclosureSummary, 'font-semibold text-foreground')}>
            Coverage and limitations
          </summary>
          <div className="grid gap-4 pb-2 text-muted-foreground sm:grid-cols-2">
            <div>
              <h4 className="font-semibold text-foreground">Included</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {consistency.supportedScope.map((scope) => (
                  <li key={scope}>{scope}</li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-foreground">Excluded</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {consistency.excludedScope.map((scope) => (
                  <li key={scope}>{scope}</li>
                ))}
              </ul>
            </div>
          </div>
        </details>
      ) : null}
    </section>
  );
}
