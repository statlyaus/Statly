'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

import { EmptyState } from '@/components/ui/EmptyState';
import { RowChevron } from '@/components/ui/RowChevron';
import { SearchField } from '@/components/ui/SearchField';
import { buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';

import { ClubBadge } from './ClubBadge';
import { FilterPending } from './FilterPending';
import { formatSigned, TOO_EARLY } from './tradePageModel';
import { tradesListHref, type TradesListQuery } from './tradesListQuery';
import { rowSides } from './tradesPreviewModel';

/**
 * One trade: the lead side (the chosen club, else the club ahead) against the others, the lead's
 * result and everything it got, wrapped rather than cut off. One row per trade, so a two-club margin
 * is never shown twice. A trade with a part not valued yet is too early to call: no club's result
 * stands alone, and the values so far are listed for every club.
 */
function TradeRow({
  story,
  query,
  search,
  selected,
}: {
  story: AflTradeStorySampleSummary;
  query: TradesListQuery;
  search: string;
  selected: boolean;
}) {
  const sides = rowSides(story, query.club);
  return (
    <li>
      <Link
        href={tradesListHref({ ...query, trade: story.tradeId, search })}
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
                  {sides.tooEarly ? TOO_EARLY : formatSigned(sides.lead.net)}
                </b>
                <RowChevron className="lg:hidden" />
              </span>
            </span>
            <span className="ts-small text-pretty text-muted-foreground lg:group-aria-[current=true]:text-foreground">
              {sides.tooEarly
                ? `${[sides.lead, ...sides.others]
                    .map(
                      ({ clubName, net, provisional }) =>
                        `${clubName} ${formatSigned(net)}${provisional ? '*' : ''}`
                    )
                    .join(', ')}. `
                : null}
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

/** How long typing rests before the address follows; Safari refuses a flood of history changes. */
const ADDRESS_SETTLE_MS = 300;

/**
 * Keeps `q` in the address in step with the search box, without a new history entry or a server
 * request, so a reload, a shared link or Back to the list shows it as it was searched (Apple HIG,
 * "Launching"). After a filter link (which does not know the search), it puts `q` back.
 */
function useSearchInAddress(search: string, address: string) {
  useEffect(() => {
    const listPath = window.location.pathname;
    const timer = window.setTimeout(() => {
      const { pathname, hash } = window.location;
      // A link to another page may have changed the address before this list unmounts.
      if (pathname !== listPath) return;
      const params = new URLSearchParams(window.location.search);
      if ((params.get('q') ?? '') === search) return;
      if (search) params.set('q', search);
      else params.delete('q');
      const query = params.toString();
      // Passing the router's own history state changes the address without telling the router,
      // which would otherwise cancel a link someone has just pressed.
      window.history.replaceState(
        window.history.state,
        '',
        `${pathname}${query ? `?${query}` : ''}${hash}`
      );
    }, ADDRESS_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [search, address]);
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
  const searchParams = useSearchParams();
  // Starts from the address: the request's on the server, the restored entry's on Back. Later
  // filter links keep what is typed, because the list stays mounted.
  const [searchQuery, setSearchQuery] = useState(() => searchParams?.get('q')?.trim() ?? '');
  const searchId = useId();
  const trimmedSearch = searchQuery.trim();
  useSearchInAddress(trimmedSearch, searchParams?.toString() ?? '');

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
              href={tradesListHref({
                ...query,
                year: null,
                years: undefined,
                trade: null,
                search: trimmedSearch,
              })}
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
              search={trimmedSearch}
              selected={story.tradeId === selectedId}
            />
          ))}
        </ul>
      )}
    </>
  );
}
