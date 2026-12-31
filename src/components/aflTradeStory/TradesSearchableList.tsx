'use client';

import { useId } from 'react';
import Link from 'next/link';

import { EmptyState } from '@/components/ui/EmptyState';
import { RowChevron } from '@/components/ui/RowChevron';
import { SearchField } from '@/components/ui/SearchField';
import { buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';

import { ClubBadge } from './ClubBadge';
import { FilterPending } from './FilterPending';
import { FilterLink, type Follow } from './TradesRail';
import { formatSigned, TOO_EARLY } from './tradePageModel';
import {
  tooEarly,
  tradesListHref,
  type TradesListQuery,
  type TradesListRow,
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
  selected,
}: {
  story: TradesListRow;
  query: TradesListQuery;
  selected: boolean;
}) {
  const sides = rowSides(story, query.club);
  const early = tooEarly(story);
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
        <FilterPending />
      </Link>
    </li>
  );
}

/** The search box and the trades the filters and the search leave. */
export function TradesSearchableList({
  shown,
  query,
  selectedId,
  listKey,
  clubName,
  yearsShown,
  searchText,
  follow,
  onSearch,
}: {
  shown: readonly TradesListRow[];
  query: TradesListQuery;
  selectedId: string | null;
  listKey: string;
  clubName: string | null;
  yearsShown: string | number | null;
  searchText: string;
  follow: Follow;
  onSearch: (text: string) => void;
}) {
  const searchId = useId();
  const { search } = query;

  return (
    <>
      <div className="border-b border-border px-4 py-3">
        <label htmlFor={searchId} className="sr-only">
          Search trades by player, club, or year
        </label>
        <SearchField
          id={searchId}
          size="sm"
          value={searchText}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="Search player, club, or year"
        />
        {search ? (
          <p role="status" className="mt-2 ts-small text-muted-foreground">
            {`${shown.length.toLocaleString('en-AU')} ${shown.length === 1 ? 'trade matches' : 'trades match'}`}
          </p>
        ) : null}
      </div>

      {shown.length === 0 && !search ? (
        <EmptyState
          message={`No trades match. ${clubName ?? 'No club'} made no trade in ${yearsShown ?? ''}.`}
          action={
            <FilterLink
              to={{ ...query, year: null, years: undefined, trade: null }}
              follow={follow}
              className={textLinkStyles}
            >
              Show every year
            </FilterLink>
          }
        />
      ) : shown.length === 0 ? (
        <EmptyState
          message={`No ${clubName ? `${clubName} ` : ''}trades match "${search}"${yearsShown ? ` in ${yearsShown}` : ''}.`}
          action={
            <button
              type="button"
              onClick={() => onSearch('')}
              className={buttonStyles({ size: 'sm' })}
            >
              Clear search
            </button>
          }
        />
      ) : (
        <ul key={listKey} className="trades-enter divide-y divide-border border-b border-border">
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
    </>
  );
}
