'use client';

import { useMemo, type ReactNode } from 'react';
import Link from 'next/link';

import { ShareButton } from '@/components/ui/ShareButton';

import './tradeStory.css';
import { FocusOnOpen } from './FocusOnOpen';
import { buildTradesFilterChoices, TradesFilterForm, TradesRail } from './TradesRail';
import { useTradesRows } from './TradesRows';
import { TradesSearchableList } from './TradesSearchableList';
import { clubChainsHref, nameList } from './tradePageModel';
import {
  filterTrades,
  tradesListHref,
  type TradesListQuery,
  type TradesListRow,
} from './tradesListQuery';
import { openTrade, rowSides } from './tradesPreviewModel';
import { useTradesListQuery } from './useTradesListQuery';

const underline = 'underline underline-offset-2';

/** A trade as the list names it, the lead side first: "Richmond v Geelong, 2020". */
function tradeName(story: TradesListRow, club: string | null) {
  const sides = rowSides(story, club);
  const clubs = sides
    ? [sides.lead, ...sides.others].map(({ clubName }) => clubName)
    : story.clubNames;
  return `${clubs.join(' v ')}, ${story.year}`;
}

/**
 * The public list of graded trades (/afl/trades, owner design F6, 2026-11-22): filters, one row per
 * trade, and the chosen trade open beside them. From 1024px the list and preview sit side by side
 * (with the filter rail from 1280px), each scrolling on its own; narrower, the list, or the preview
 * alone once a trade is chosen.
 *
 * The filters and the search answer in the browser from the trades it already holds; the preview is the
 * server's, so it dims until the new list's trade lands.
 */
export function TradesListPage({
  query: answered,
  sourceLabel,
  preview,
  unrecognised = [],
}: {
  /** The query the address asked for, which `preview` answers. */
  query: TradesListQuery;
  /** Where the values come from, as the page credits them. */
  sourceLabel: string;
  /** The open trade, or null when there is none to show. */
  preview: ReactNode;
  /** What the address asked for that the list does not have, from `tradesListUnrecognised`. */
  unrecognised?: readonly string[];
}) {
  const stories = useTradesRows();
  const { query, waiting, searchText, follow, choose, type } = useTradesListQuery(answered);
  const filterChoices = useMemo(() => buildTradesFilterChoices(stories, query), [stories, query]);
  const { years, clubs } = filterChoices;
  const shown = useMemo(() => filterTrades(stories, query), [stories, query]);
  const club = clubs.find(({ slug }) => slug === query.club) ?? null;
  const selectedId = useMemo(() => openTrade(stories, query)?.tradeId ?? null, [stories, query]);
  // Narrow screens show the preview alone only when the address names a trade.
  const previewing = preview !== null && query.trade !== null && selectedId === query.trade;
  const yearsShown = query.years?.join(', ') ?? query.year;
  const heading = [
    club?.name,
    yearsShown ?? `${years.at(-1)} to ${years[0]}`,
    `${shown.length} trade${shown.length === 1 ? '' : 's'}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const anyProvisional = shown.some((story) =>
    story.results?.some(({ provisional }) => provisional)
  );
  const anyProjected = shown.some((story) => story.results?.some(({ projected }) => projected));
  // Picking a trade or a filter changes the page in place and keeps its title, so this line says
  // what is now shown (WCAG 4.1.3).
  const open = preview === null ? null : shown.find(({ tradeId }) => tradeId === selectedId);
  const count = `${shown.length === 0 ? 'No' : shown.length} ${club ? `${club.name} ` : ''}${
    shown.length === 1 ? 'trade' : 'trades'
  }`;
  const from = query.years ? nameList(query.years.map(String)) : (query.year ?? 'every year');
  const order = query.sort === 'biggest' ? 'biggest result first' : 'newest first';
  // A new filter is a new list: keying it on the filters fades it in rather than swapping it at once.
  const listKey = [query.year, query.years?.join(','), query.club, query.sort].join('|');
  // The list says how many trades match a search, so this line leaves the count to it and keeps
  // the order, which the list does not say.
  const status = [
    query.search ? `Listed ${order}.` : `${count} from ${from}, ${order}.`,
    open ? `Showing ${tradeName(open, query.club)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  // Below 1024px the second row takes the spare height: shared out, a short list would leave a gap
  // under the filters and move the page as a search narrows it.
  return (
    <div
      className="afl-trade-story grid min-h-screen grid-rows-[auto_1fr] print:h-auto lg:h-[calc(100dvh-4rem)] lg:min-h-0 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)] xl:grid-cols-[14rem_20rem_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)]"
      data-surface="paper"
    >
      <div className="lg:col-span-2 xl:hidden">
        <TradesFilterForm query={query} choices={filterChoices} choose={choose} />
      </div>

      {/* From 1280px the rail sits on the left but comes after the list in reading order, so the
          heading is read first (WCAG 1.3.2). */}
      <section
        aria-labelledby="results-heading"
        className={`relative bg-card print:overflow-visible lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-border xl:col-start-2 xl:row-start-1 ${previewing ? 'max-lg:hidden' : ''}`}
      >
        <div className="px-4 pt-4 pb-3">
          {/* Shares the list as filtered, without an open trade: a link titled for the list should
              not open on one trade's preview. */}
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <h1 className="font-display ts-head font-extrabold tracking-tight">
              AFL trades, valued
            </h1>
            <ShareButton url={tradesListHref({ ...query, trade: null })} />
          </div>
          <p className="mt-1 ts-small text-muted-foreground">
            Each club’s result so far, in PAV. {sourceLabel}.{' '}
            <Link href="/afl/trades/method" prefetch={false} className={underline}>
              How this works
            </Link>
          </p>
        </div>
        {unrecognised.length > 0 && !waiting ? (
          <p
            role="status"
            className="mx-4 mb-3 border border-foreground bg-muted px-3 py-2 ts-small"
          >
            We do not have {nameList(unrecognised)}, so the list leaves{' '}
            {unrecognised.length === 1 ? 'it' : 'them'} out.
          </p>
        ) : null}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-y-[1.5px] border-foreground px-4 py-3">
          <h2 id="results-heading" className="font-display ts-body font-extrabold">
            {heading}
          </h2>
          {club ? (
            <Link
              href={clubChainsHref(club.clubId, club.name, 'public')}
              prefetch={false}
              className={`ts-small ${underline}`}
            >
              {club.name}’s trades
            </Link>
          ) : null}
        </div>
        {preview ? (
          <a
            href="#trade-preview"
            className={`sr-only focus:not-sr-only focus:mx-4 focus:mt-3 focus:inline-flex focus:min-h-11 focus:items-center ts-small max-lg:hidden ${underline}`}
          >
            Skip to the selected trade
          </a>
        ) : null}
        <TradesSearchableList
          shown={shown}
          query={query}
          selectedId={selectedId}
          listKey={listKey}
          clubName={club?.name ?? null}
          yearsShown={yearsShown}
          searchText={searchText}
          follow={follow}
          onSearch={type}
        />
        {anyProvisional ? (
          <p className="px-4 pt-4 ts-small text-muted-foreground">
            <span aria-hidden="true">* </span>A value is not in yet, so this result will change.
          </p>
        ) : null}
        {anyProjected ? (
          <p className="px-4 pt-2 pb-4 ts-small text-muted-foreground">
            Projected: no season has been played since the trade, so each player is valued from his
            PAV before it and each pick from its slot.
          </p>
        ) : null}
      </section>

      <div className="hidden xl:col-start-1 xl:row-start-1 xl:flex xl:min-h-0 xl:flex-col">
        <TradesRail query={query} choices={filterChoices} follow={follow} />
      </div>

      {preview ? (
        <div
          className={`relative px-4 py-4 lg:min-h-0 lg:overflow-y-auto lg:px-6 xl:col-start-3 xl:row-start-1 ${previewing ? '' : 'max-lg:hidden'}`}
        >
          {previewing ? (
            <>
              {/* The list and its h1 are hidden below 1024px while a trade is open. */}
              <h1 className="sr-only lg:hidden">AFL trades, valued</h1>
              <Link
                href={tradesListHref({ ...query, trade: null })}
                prefetch={false}
                className={`mb-3 inline-flex min-h-11 items-center ts-body lg:hidden ${underline}`}
              >
                ← All trades
              </Link>
            </>
          ) : null}
          <div className="trades-preview">{preview}</div>
          {waiting ? <span data-filter-pending hidden /> : null}
        </div>
      ) : null}

      <FocusOnOpen openId={previewing ? selectedId : null} targetId="trade-preview-title" />
      <p aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
