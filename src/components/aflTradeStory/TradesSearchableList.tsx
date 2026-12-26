'use client';

import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

import { EmptyState } from '@/components/ui/EmptyState';
import { RowChevron } from '@/components/ui/RowChevron';
import { SearchField } from '@/components/ui/SearchField';
import { buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';

import { ClubBadge } from './ClubBadge';
import { FilterPending } from './FilterPending';
import { useReportUncounted } from './SearchCounted';
import { formatSigned, TOO_EARLY } from './tradePageModel';
import {
  matchesTradeSearch,
  tooEarly,
  tradeSearchText,
  tradesListHref,
  type TradesListQuery,
} from './tradesListQuery';
import { rowSides } from './tradesPreviewModel';

/**
 * One trade: the lead side (the chosen club, else the club ahead) against the others, the lead's
 * result and everything it got, wrapped rather than cut off. One row per trade, so a two-club margin
 * is never shown twice. While part of the trade has no value yet the row says so in the result's
 * place, with the lead side's net so far small beneath it, so the net does not read as a win.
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
  const early = tooEarly(story);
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
                <span className="grid text-right">
                  {early ? <b className="font-semibold">{TOO_EARLY}</b> : null}
                  <span className={`tabular-nums ${early ? 'ts-small' : 'font-semibold'}`}>
                    {early ? (
                      <span className="sr-only">{`, ${sides.lead.clubName} so far `}</span>
                    ) : null}
                    {formatSigned(sides.lead.net)}
                    {sides.lead.provisional ? (
                      <>
                        <span aria-hidden="true">*</span>
                        <span className="sr-only">, part not valued yet</span>
                      </>
                    ) : null}
                  </span>
                </span>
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

/** How long typing rests before the address follows; Safari refuses a flood of history changes. */
const ADDRESS_SETTLE_MS = 300;

/**
 * Whether a click will change this window's address: not a new tab or window, another scheme, or a
 * link within the page or to where the reader already is.
 */
function changesAddress(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return false;
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link?.href || (link.target !== '' && link.target !== '_self')) return false;
  const to = new URL(link.href);
  const { origin, pathname, search } = window.location;
  return (
    /^https?:$/u.test(to.protocol) &&
    (to.origin !== origin || to.pathname !== pathname || to.search !== search)
  );
}

/**
 * Keeps `q` in the address in step with the search box, without a new history entry, so a reload, a
 * shared link or Back to the list shows it as it was searched (Apple HIG, "Launching"). After a
 * filter link (which may not know the search yet), it puts `q` back.
 *
 * A new search looks through every year, so it also moves the year filter to "all", and clearing it
 * goes back to the year the reader was on. A year picked during a search narrows it. The browser only
 * holds the trades of the list it was sent, so unless that is all of them (`complete`) the server
 * answers the new address. Returns true while that answer is on its way.
 */
function useSearchInAddress(search: string, address: string, complete: boolean): boolean {
  const router = useRouter();
  const [loading, startLoading] = useTransition();
  /** The search the address last followed, so a filter link is told apart from typing. */
  const followed = useRef(search);
  const yearBefore = useRef<string | null>(null);
  useEffect(() => {
    const listPath = window.location.pathname;
    const timer = window.setTimeout(() => {
      const { pathname, hash } = window.location;
      // A link to another page may have changed the address before this list unmounts.
      if (pathname !== listPath) return;
      const params = new URLSearchParams(window.location.search);
      const isNewSearch = followed.current === '' && search !== '';
      followed.current = search;
      if ((params.get('q') ?? '') === search) return;
      if (search) params.set('q', search);
      else params.delete('q');
      if (isNewSearch && params.get('year') !== 'all') {
        yearBefore.current = params.get('year') ?? '';
        params.set('year', 'all');
      } else if (!search && yearBefore.current !== null) {
        if (params.get('year') === 'all') {
          if (yearBefore.current) params.set('year', yearBefore.current);
          else params.delete('year');
        }
        yearBefore.current = null;
      }
      const query = params.toString();
      const next = `${pathname}${query ? `?${query}` : ''}${hash}`;
      // Passing the router's own history state changes the address without telling the router,
      // which would otherwise make a request the list does not need.
      if (complete) window.history.replaceState(window.history.state, '', next);
      else startLoading(() => router.replace(next, { scroll: false }));
    }, ADDRESS_SETTLE_MS);
    // A link pressed before typing rests wins: following the search now would cancel it. The address
    // it lands on starts this again. A link that leaves the address as it is would never start it
    // again, so the search goes on waiting through that one.
    const onClick = (event: MouseEvent) => {
      if (!changesAddress(event)) return;
      window.clearTimeout(timer);
      // The link's own year stands: the search is not new once the reader has moved on from typing.
      followed.current = search;
    };
    document.addEventListener('click', onClick, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', onClick, true);
    };
    // The router is stable; a new object from it must not restart the wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, address, complete]);
  return loading;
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
  const [searchQuery, setSearchQuery] = useState(() =>
    tradeSearchText(searchParams?.get('q') ?? '')
  );
  const searchId = useId();
  const trimmedSearch = tradeSearchText(searchQuery);
  // The browser holds every trade it needs to search: no year or search has narrowed the list.
  const complete = query.year === null && query.years === undefined && !query.search;
  const loading = useSearchInAddress(trimmedSearch, searchParams?.toString() ?? '', complete);
  const waiting = loading || (!complete && trimmedSearch !== (query.search ?? ''));

  // The filters' counts come from the server, so they step aside while the box holds a search it has
  // not counted: the options below 1280px by this, the rail's by the mark below (tradeStory.css).
  const uncounted = trimmedSearch !== (query.search ?? '');
  useReportUncounted(uncounted);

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
            {waiting
              ? 'Searching…'
              : `${visibleTrades.length.toLocaleString('en-AU')} ${visibleTrades.length === 1 ? 'trade matches' : 'trades match'}`}
          </p>
        ) : null}
        {waiting ? <span data-filter-pending="list" hidden /> : null}
        {uncounted ? <span data-search-uncounted hidden /> : null}
      </div>

      {shown.length === 0 && !waiting && !trimmedSearch ? (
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
      ) : visibleTrades.length === 0 && waiting ? null : visibleTrades.length === 0 ? (
        <EmptyState
          message={`No ${clubName ? `${clubName} ` : ''}trades match "${trimmedSearch}"${yearsShown ? ` in ${yearsShown}` : ''}.`}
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
