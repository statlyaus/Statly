import Link from 'next/link';

import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles } from '@/components/ui/controlStyles';
import { aflDraftTradeOutcomeAcquisitionKey } from '@/types/aflDraftTradeOutcomes';
import type { AflDraftTradeOutcomeListResponse } from '@/types/aflDraftTradeOutcomes';

import { OutcomeAcquisitionCard } from './OutcomeAcquisitionCard';
import { OutcomeFilterForm } from './OutcomeFilterForm';
import { OutcomeReleaseDetails } from './OutcomeReleaseDetails';
import { nextPageHref, type OutcomeQuery } from './outcomesExplorerModel';

type Props = {
  response: AflDraftTradeOutcomeListResponse;
  query: OutcomeQuery;
  filterNotice?: string | null;
};
export function AflDraftTradeOutcomesExplorer({ response, query, filterNotice = null }: Props) {
  const metricUnits = new Map(
    response.metricDefinitions.map((definition) => [definition.metric, definition.unit])
  );
  const isPublished = response.consistency.selection === 'active';
  const release = response.consistency.release;
  const releaseLabel = !isPublished
    ? 'Outcome release not published'
    : response.consistency.freshness === 'withdrawn'
      ? 'Factual release withdrawn'
      : response.consistency.freshness === 'stale'
        ? 'Reviewed release · update overdue'
        : 'Reviewed factual release';

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="outcomes-overview-heading"
        className="overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm"
      >
        <div className="border-b border-border bg-muted/40 px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold text-muted-foreground">
                Recorded facts and independent checks
              </p>
              <h2
                id="outcomes-overview-heading"
                className="mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
              >
                Check what each AFL acquisition produced
              </h2>
              <p className="mt-3 text-sm leading-7 text-muted-foreground sm:text-base">
                Compare recorded games, goals, coaches votes, Brownlow votes, and structured
                achievements with independently observed evidence using the same player identity,
                competition scope, club-custody window, and effective-through date.
              </p>
            </div>
            <span
              className={`inline-flex rounded-full border px-3 py-1.5 text-xs font-semibold ${
                response.consistency.freshness === 'withdrawn'
                  ? 'border-destructive/30 bg-destructive/10 text-destructive-text'
                  : 'border-border bg-background text-foreground'
              }`}
            >
              {releaseLabel}
            </span>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {filterNotice ? (
            <p
              role="status"
              className="mb-5 rounded-lg border border-border bg-muted px-4 py-3 text-sm leading-6 text-foreground"
            >
              {filterNotice}
            </p>
          ) : null}
          {!isPublished ? (
            <div
              role="status"
              className="rounded-xl border border-border bg-muted/40 p-5 text-foreground"
            >
              <h3 className="text-base font-semibold">Checks are implemented but not activated</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                A public row appears only after stable player identity, source rights, matching
                metric scope, and one exact reviewed release are all available. Missing evidence
                stays unavailable; zero remains a real checked value.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href="/draft/trades" className={buttonStyles()}>
                  Explore trade archive
                </Link>
                <Link href="/draft/outcomes/methodology" className={buttonStyles()}>
                  Outcome check methodology
                </Link>
              </div>
            </div>
          ) : null}
          {isPublished && release ? (
            <OutcomeReleaseDetails consistency={response.consistency} release={release} />
          ) : null}

          <OutcomeFilterForm query={query} metricDefinitions={response.metricDefinitions} />
        </div>
      </section>

      <section aria-labelledby="metric-definitions-heading">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold text-muted-foreground">Metric contract</p>
          <h2 id="metric-definitions-heading" className="mt-2 text-2xl font-bold text-foreground">
            What Statly checks
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Each number keeps its own definition and evidence. An upstream total with an
            undocumented scope cannot silently become an AFL career or receiving-club total.
          </p>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {response.metricDefinitions.map((definition) => (
            <article
              key={definition.metric}
              className="rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm"
            >
              <h3 className="text-base font-semibold text-foreground">{definition.label}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {definition.description}
              </p>
              <p className="mt-3 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
                {definition.comparisonBasis}
              </p>
            </article>
          ))}
        </div>
      </section>

      {response.items.length > 0 ? (
        <section aria-labelledby="outcome-results-heading">
          <h2 id="outcome-results-heading" className="text-2xl font-bold text-foreground">
            Checked acquisitions
          </h2>
          <div className="mt-5 space-y-5">
            {response.items.map((item) => (
              <OutcomeAcquisitionCard
                key={aflDraftTradeOutcomeAcquisitionKey(item)}
                item={item}
                metricUnits={metricUnits}
              />
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            <p className="text-sm text-muted-foreground">
              Showing {response.items.length.toLocaleString('en-AU')}
              {response.page.total === null
                ? ' checked acquisitions on this page'
                : ` of ${response.page.total.toLocaleString('en-AU')} checked acquisitions`}
            </p>
            {response.page.nextCursor ? (
              <Link
                href={nextPageHref(query, response.page.nextCursor)}
                rel="next"
                className={buttonStyles()}
              >
                Next results
              </Link>
            ) : null}
          </div>
        </section>
      ) : isPublished ? (
        <section aria-labelledby="outcome-empty-heading">
          <EmptyState
            title={
              response.consistency.freshness === 'withdrawn'
                ? 'Outcome rows are unavailable'
                : 'No acquisitions match these filters'
            }
            headingLevel={2}
            titleId="outcome-empty-heading"
            message={
              response.consistency.freshness === 'withdrawn'
                ? 'This factual release has been withdrawn, so Statly is not serving any of its outcome rows.'
                : 'Try clearing one or more filters. A recorded zero still counts as a result and is never hidden as missing data.'
            }
            action={
              response.consistency.freshness !== 'withdrawn' ? (
                <Link href="/draft/outcomes" className={buttonStyles()}>
                  Clear all filters
                </Link>
              ) : undefined
            }
            className="border border-border bg-card"
          />
        </section>
      ) : null}
    </div>
  );
}
