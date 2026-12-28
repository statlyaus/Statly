'use client';

import { useDeferredValue, useId, useMemo, useState } from 'react';
import Link from 'next/link';

import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import { EmptyState } from '@/components/ui/EmptyState';
import { SearchField } from '@/components/ui/SearchField';
import { draftHubHeroShellClass, draftHubSkyPillClass } from '@/components/draft/draftHubChrome';
import type { DraftClubTradeRefRow } from '@/lib/draftTrades/contracts';
import { filterClubTradeRefs } from '@/lib/draftTrades/clubTradeRefSearch';
import {
  badgeStyles,
  buttonStyles,
  fieldLabelStyles,
  tableStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

function clubLinkLabel(ref: DraftClubTradeRefRow): string {
  return `${ref.title} (${ref.year}). View trade detail.`;
}

export function DraftClubTradeHistory({
  clubSlug,
  clubName,
  refs,
  exportYear,
}: {
  clubSlug: string;
  clubName: string;
  refs: DraftClubTradeRefRow[];
  exportYear: number | null;
}) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const searchId = useId();

  const filtered = useMemo(() => filterClubTradeRefs(refs, deferredQuery), [refs, deferredQuery]);

  const yearSpan = useMemo(() => {
    if (refs.length === 0) return null;
    const years = refs.map((r) => r.year);
    return { min: Math.min(...years), max: Math.max(...years) };
  }, [refs]);

  // No year means nothing to export: the route would answer with an error file.
  const exportHref =
    exportYear != null
      ? `/api/draft-trades/export?club=${encodeURIComponent(clubSlug)}&year=${encodeURIComponent(String(exportYear))}`
      : null;

  return (
    <section className="space-y-6">
      <div className={draftHubHeroShellClass}>
        <div className="mb-5 flex flex-col gap-5 border-b border-brand-bar/20 pb-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold text-brand-bar">Club trade history</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <DraftTeamLogo team={clubName} size={36} withCircle />
              <h2 className="heading-section text-foreground">{clubName}</h2>
            </div>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
              Every recorded draft trade involving {clubName}. Search by title, year, pick text, or
              trade id, then open a row for the full breakdown on the trade page.
            </p>
            <nav
              className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
              aria-label="Draft hub"
            >
              <Link
                href="/draft/trades"
                className={cn(textLinkStyles, 'font-medium text-brand-bar')}
              >
                All trades
              </Link>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <Link
                href="/draft/clubs"
                className={cn(textLinkStyles, 'font-medium text-brand-bar')}
              >
                Club directory
              </Link>
            </nav>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            {exportHref && (
              <a href={exportHref} className={buttonStyles({ variant: 'primary', size: 'sm' })}>
                {`Export ${exportYear} CSV`}
              </a>
            )}
            <span className={`${draftHubSkyPillClass} tabular-nums`}>{refs.length} trades</span>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="border border-border bg-card p-4">
            <p className="text-xs font-semibold text-muted-foreground">Trades on file</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
              {refs.length}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Rows in this club&apos;s history (newest year first).
            </p>
          </div>
          <div className="border border-border bg-card p-4">
            <p className="text-xs font-semibold text-muted-foreground">Year span</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
              {yearSpan ? `${yearSpan.min}–${yearSpan.max}` : '—'}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">Coverage in the current dataset.</p>
          </div>
          <div className="border border-border bg-card p-4">
            <p className="text-xs font-semibold text-muted-foreground">Export anchor year</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
              {exportYear ?? '—'}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Used for the CSV export shortcut (latest season in list).
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 border border-border bg-card p-4">
          <label className={cn(fieldLabelStyles, 'w-full max-w-2xl')} htmlFor={searchId}>
            <span className="text-sm font-medium">Search</span>
            <SearchField
              id={searchId}
              size="sm"
              placeholder="Title, year, pick text, trade id…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {filtered.length === refs.length
              ? 'Showing all rows.'
              : `Showing ${filtered.length} of ${refs.length} rows.`}
            {filtered.length === 0 && refs.length > 0 ? ' Try fewer or different keywords.' : ''}
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className={badgeStyles({ tone: 'neutral', size: 'sm' })}>
            {filtered.length} results
          </span>
          <span className={badgeStyles({ tone: 'brand', size: 'sm', caps: false })}>
            {clubName}
          </span>
          {query.trim() ? (
            <span className={badgeStyles({ tone: 'neutral', size: 'sm', caps: false })}>
              Query: {query.trim()}
            </span>
          ) : null}
        </div>
      </div>

      <div className="space-y-3 md:hidden">
        {filtered.map((ref) => (
          <article
            key={`card-${ref.tradeId}`}
            className="border border-border bg-card p-4 transition hover:border-border hover:bg-muted"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground tabular-nums">
                {ref.year}
              </span>
              <span className={badgeStyles({ tone: 'muted', size: 'sm' })}>#{ref.seqInYear}</span>
            </div>
            <h3 className="heading-card mt-2 text-foreground">
              <Link
                href={`/draft/trades/${ref.tradeId}`}
                className={textLinkStyles}
                aria-label={clubLinkLabel(ref)}
              >
                {ref.title}
              </Link>
            </h3>
            <p className="mt-2 text-sm leading-snug text-muted-foreground">
              {ref.assetsRaw || 'No raw club return recorded.'}
            </p>
          </article>
        ))}
        {filtered.length === 0 && refs.length > 0 && (
          <div className="border border-border bg-background py-10 text-center text-sm text-muted-foreground">
            No rows match your search.
          </div>
        )}
      </div>

      <div className="hidden md:block">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Trade index</p>
            <h3 className="heading-card text-foreground">Scan this club</h3>
            <p className="text-sm text-muted-foreground">
              Newest season first. Select a trade title for the full page.
            </p>
          </div>
          <div className="border border-border bg-background px-3 py-1 text-sm text-muted-foreground">
            {filtered.length} visible
          </div>
        </div>

        {filtered.length === 0 && refs.length > 0 ? (
          <EmptyState
            message="No rows match your search."
            className="border border-border bg-card"
          />
        ) : (
          <div className={tableStyles.frame}>
            <table className={tableStyles.table}>
              <caption className="sr-only">{clubName} trades</caption>
              <thead>
                <tr className={tableStyles.headRow}>
                  <th scope="col" className={tableStyles.th}>
                    Year
                  </th>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                    #
                  </th>
                  <th scope="col" className={tableStyles.th}>
                    Trade
                  </th>
                  <th scope="col" className={tableStyles.th}>
                    Club return (raw)
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((ref) => (
                  <tr key={ref.tradeId} className={tableStyles.linkRow}>
                    <td className={cn(tableStyles.td, 'tabular-nums')}>{ref.year}</td>
                    <td className={cn(tableStyles.td, tableStyles.number)}>{ref.seqInYear}</td>
                    <td className={cn(tableStyles.td, 'max-w-[min(28rem,40vw)]')}>
                      <Link
                        href={`/draft/trades/${ref.tradeId}`}
                        className={cn(textLinkStyles, 'font-medium')}
                        aria-label={clubLinkLabel(ref)}
                      >
                        {ref.title}
                      </Link>
                    </td>
                    <td className={cn(tableStyles.td, 'min-w-48 text-muted-foreground')}>
                      {ref.assetsRaw || 'No raw club return recorded'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
