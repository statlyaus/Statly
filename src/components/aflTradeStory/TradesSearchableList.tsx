'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';

import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

import { EmptyState } from '@/components/ui/EmptyState';
import { RowChevron } from '@/components/ui/RowChevron';
import { SearchField } from '@/components/ui/SearchField';
import { buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';

import { ClubBadge } from './ClubBadge';
import { FilterPending } from './FilterPending';
import { formatSigned } from './tradePageModel';
import { tradesListHref, type TradesListQuery } from './tradesListQuery';
import { rowSides } from './tradesPreviewModel';

/**
 * One trade: the lead side (the chosen club, else the club ahead) against the others, the lead's
 * result and everything it got, wrapped rather than cut off. One row per trade, so a two-club margin
 * is never shown twice.
 */
function TradeRow({
  story,
  query,
  selected,
}: {
  story: AflTradeStorySampleSummary;
  query: TradesListQuery;
  selected: boolean;
}) {
  const sides = rowSides(story, query.club);
  return (
    <li>
      <Link
        href={tradesListHref({ ...query, trade: story.tradeId })}
        prefetch={false}
        aria-current={selected ? 'true' : undefined}
        className="trade-row group ts-inset-focus grid min-h-11 gap-1 px-4 py-3 hover:bg-muted lg:aria-[current=true]:bg-warning lg:aria-[current=true]:text-warning-foreground"
      >
        {sides === null ? (
          <span className="ts-body font-medium">{story.clubNames.join(' ⇄ ')}</span>
        ) : (
          <>
            {/* Wraps so a three- or four-club trade fits a 320px phone (WCAG 1.4.10). */}
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <ClubBadge clubName={sides.lead.clubName} />
              {sides.others.map(({ clubId, clubName }) => (
                <span key={clubId} className="flex items-center gap-2">
                  <span className="ts-small">v</span>
                  <ClubBadge clubName={clubName} />
                </span>
              ))}
              {/* Below 1024px the row opens the trade page, so it shows a chevron; from 1024px it
                  opens the preview beside the list and is marked as current instead. */}
              <span className="ml-auto flex items-center gap-1">
                <b className="text-right font-semibold tabular-nums">
                  {formatSigned(sides.lead.net)}
                  {sides.lead.provisional ? (
                    <>
                      <span aria-hidden="true">*</span>
                      <span className="sr-only">, part not valued yet</span>
                    </>
                  ) : null}
                </b>
                <RowChevron className="lg:hidden" />
              </span>
            </span>
            <span className="ts-small text-pretty text-muted-foreground lg:group-aria-[current=true]:text-foreground">
              {sides.lead.clubName} got{' '}
              {sides.lead.received.length === 0 ? 'nothing' : sides.lead.received.join(', ')}
              {sides.lead.projected ? ', projected' : ''}
            </span>
          </>
        )}
        <FilterPending scope="trade" />
      </Link>
    </li>
  );
}

export function matchesTradeSearch(story: AflTradeStorySampleSummary, rawSearch: string): boolean {
  const normalized = rawSearch.trim().toLowerCase();
  if (!normalized) return true;

  const haystack = [
    String(story.year),
    ...story.clubNames,
    ...(story.results?.flatMap((result) => [result.clubName, ...result.received]) ?? []),
  ]
    .join(' ')
    .toLowerCase();

  return haystack.includes(normalized);
}

export function TradesSearchableList({
  shown,
  query,
  selectedId,
  listKey,
  clubName,
  yearsShown,
}: {
  shown: readonly AflTradeStorySampleSummary[];
  query: TradesListQuery;
  selectedId: string | null;
  listKey: string;
  clubName: string | null;
  yearsShown: string | number | null;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const searchId = useId();
  const trimmedSearch = searchQuery.trim();

  const visibleTrades = useMemo(
    () =>
      trimmedSearch ? shown.filter((story) => matchesTradeSearch(story, trimmedSearch)) : shown,
    [shown, trimmedSearch]
  );

  return (
    <>
      <div className="border-b border-border px-4 py-3">
        <label htmlFor={searchId} className="sr-only">
          Search trades by player, club, or year
        </label>
        <SearchField
          id={searchId}
          size="sm"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search player, club, or year"
        />
        {trimmedSearch ? (
          <p role="status" className="mt-2 ts-small text-muted-foreground">
            Showing {visibleTrades.length.toLocaleString('en-AU')} of{' '}
            {shown.length.toLocaleString('en-AU')} {shown.length === 1 ? 'trade' : 'trades'}
          </p>
        ) : null}
      </div>

      {shown.length === 0 ? (
        <EmptyState
          message={`No trades match. ${clubName ?? 'No club'} made no trade in ${yearsShown ?? ''}.`}
          action={
            <Link
              href={tradesListHref({ ...query, year: null, years: undefined, trade: null })}
              prefetch={false}
              className={textLinkStyles}
            >
              Show every year
            </Link>
          }
        />
      ) : visibleTrades.length === 0 ? (
        <EmptyState
          message={`No trades match "${trimmedSearch}".`}
          action={
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className={buttonStyles({ size: 'sm' })}
            >
              Clear search
            </button>
          }
        />
      ) : (
        <ul
          key={listKey}
          className="trades-results trades-enter divide-y divide-border border-b border-border"
        >
          {visibleTrades.map((story) => (
            <TradeRow
              key={story.tradeId}
              story={story}
              query={query}
              selected={story.tradeId === selectedId}
            />
          ))}
        </ul>
      )}
    </>
  );
}
