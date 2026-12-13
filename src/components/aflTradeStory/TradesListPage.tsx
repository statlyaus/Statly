import Link from 'next/link';

import type {
  AflTradeStorySampleList,
  AflTradeStorySampleSummary,
} from '@/server/aflTradeIntelligence/development/tradeStorySamples';

import { EmptyState } from '@/components/ui/EmptyState';
import { ShareButton } from '@/components/ui/ShareButton';
import { textLinkStyles } from '@/components/ui/controlStyles';

import './tradeStory.css';
import { ClubBadge } from './ClubBadge';
import { FilterPending } from './FilterPending';
import { FocusOnOpen } from './FocusOnOpen';
import { TradePreview } from './TradePreview';
import { buildTradesFilterChoices, TradesFilterForm, TradesRail } from './TradesRail';
import { clubChainsHref, formatSigned, nameList, type AflTradePageModel } from './tradePageModel';
import { filterTrades, tradesListHref, type TradesListQuery } from './tradesListQuery';
import { rowSides } from './tradesPreviewModel';

const underline = 'underline underline-offset-2';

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
              <b className="ml-auto text-right font-semibold tabular-nums">
                {formatSigned(sides.lead.net)}
                {sides.lead.provisional ? (
                  <>
                    <span aria-hidden="true">*</span>
                    <span className="sr-only">, part not valued yet</span>
                  </>
                ) : null}
              </b>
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

/** A trade as the list names it, the lead side first: "Richmond v Geelong, 2020". */
function tradeName(story: AflTradeStorySampleSummary, club: string | null) {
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
 */
export function TradesListPage({
  list,
  query,
  preview,
  unrecognised = [],
}: {
  list: AflTradeStorySampleList;
  query: TradesListQuery;
  preview: AflTradePageModel | null;
  /** What the address asked for that the list does not have, from `tradesListUnrecognised`. */
  unrecognised?: readonly string[];
}) {
  const { stories, source } = list;
  const filterChoices = buildTradesFilterChoices(stories, query);
  const { years, clubs } = filterChoices;
  const shown = filterTrades(stories, query);
  const club = clubs.find(({ slug }) => slug === query.club) ?? null;
  const selectedId = preview?.story.trade.id ?? null;
  // Narrow screens show the preview alone only when the address names a trade.
  const previewing = query.trade !== null && selectedId === query.trade;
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
  const open = shown.find(({ tradeId }) => tradeId === selectedId);
  const count = `${shown.length === 0 ? 'No' : shown.length} ${club ? `${club.name} ` : ''}${
    shown.length === 1 ? 'trade' : 'trades'
  }`;
  const from = query.years ? nameList(query.years.map(String)) : (query.year ?? 'every year');
  const order = query.sort === 'biggest' ? 'biggest result first' : 'newest first';
  // A new filter is a new list: keying it on the filters fades it in rather than swapping it at once.
  const listKey = [query.year, query.years?.join(','), query.club, query.sort].join('|');
  const status = `${count} from ${from}, ${order}.${open ? ` Showing ${tradeName(open, query.club)}.` : ''}`;

  return (
    <div
      className="afl-trade-story grid min-h-screen print:h-auto lg:h-[calc(100dvh-4rem)] lg:min-h-0 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)] xl:grid-cols-[14rem_20rem_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)]"
      data-surface="paper"
    >
      <div className="lg:col-span-2 xl:hidden">
        <TradesFilterForm stories={stories} query={query} choices={filterChoices} />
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
            <ShareButton size="sm" url={tradesListHref({ ...query, trade: null })} />
          </div>
          <p className="mt-1 ts-small text-muted-foreground">
            Each club’s result so far, in PAV. {source.label}.{' '}
            <Link href="/afl/trades/method" prefetch={false} className={underline}>
              How this works
            </Link>
          </p>
        </div>
        {unrecognised.length > 0 ? (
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
              {club.name}’s trade chains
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
        {shown.length === 0 ? (
          <EmptyState
            message={`No trades match. ${club?.name ?? 'No club'} made no trade in ${yearsShown ?? ''}.`}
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
        ) : (
          <ul
            key={listKey}
            className="trades-results trades-enter divide-y divide-border border-b border-border"
          >
            {shown.map((story) => (
              <TradeRow
                key={story.tradeId}
                story={story}
                query={query}
                selected={story.tradeId === selectedId}
              />
            ))}
          </ul>
        )}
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
        <TradesRail stories={stories} query={query} choices={filterChoices} />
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
          <div key={selectedId} className="trades-preview trades-enter">
            <TradePreview model={preview} stories={stories} query={query} />
          </div>
        </div>
      ) : null}

      <FocusOnOpen openId={previewing ? selectedId : null} targetId="trade-preview-title" />
      <p aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
