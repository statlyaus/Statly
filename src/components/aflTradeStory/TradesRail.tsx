'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';

import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { cn } from '@/lib/utils';

import { ClubSquare } from './ClubBadge';
import {
  matchesTradeSearch,
  tradesListClubs,
  tradesListHref,
  tradesListYears,
  type TradesListQuery,
  type TradesListRow,
} from './tradesListQuery';
import { clubCounts, yearCounts } from './tradesPreviewModel';

// The rail shows only from xl (desktop), so its group rows stay 24px, the style guide's floor away from
// phones; twMerge lets this replace the recipe's 44px.
const railSummarySize = 'min-h-6 px-2 py-1';
const label = 'font-display ts-small font-bold tracking-[0.1em] text-muted-foreground uppercase';
/** Group headings in the filter rail: Apple's Labels and the style guide keep these out of capitals. */
const groupHeading = 'font-display ts-small font-bold text-muted-foreground';
// `rail-item` and `rail-label` carry the hover underline (tradeStory.css). The rows stack with no gap, so the focus ring sits inside each one (`ts-inset-focus`).
const item =
  'rail-item ts-inset-focus flex min-h-6 items-center justify-between gap-2 px-2 font-display ts-small font-medium transition-colors duration-100 hover:bg-card active:bg-border aria-[current=true]:font-extrabold';
// The current place is heavier type and a 3px cobalt underline (style guide, "Navigation"); sun is
// kept for the previewed trade, the one "yours and now" on the screen.
const marked = 'underline decoration-primary decoration-[3px] underline-offset-4';
const count = 'font-sans text-muted-foreground tabular-nums';

/** A menu option's count. */
const optionCount = (n: number) => ` (${n})`;

export type Follow = (next: TradesListQuery) => void;

/** A filter's address as a link; a plain press changes the list at once instead of waiting for it. */
export function FilterLink({
  to,
  follow,
  ...props
}: Omit<React.ComponentProps<typeof Link>, 'href'> & { to: TradesListQuery; follow: Follow }) {
  return (
    <Link
      {...props}
      href={tradesListHref(to)}
      prefetch={false}
      onNavigate={(event) => {
        event.preventDefault();
        follow(to);
      }}
    />
  );
}

function RailLink({
  to,
  follow,
  active,
  children,
  n,
}: {
  to: TradesListQuery;
  follow: Follow;
  active: boolean;
  children: React.ReactNode;
  n: number;
}) {
  return (
    <li>
      <FilterLink
        to={to}
        follow={follow}
        aria-current={active ? 'true' : undefined}
        className={item}
      >
        <span className={`rail-label flex min-w-0 items-center gap-1.5 ${active ? marked : ''}`}>
          {children}
        </span>
        <span className={count}>{n}</span>
      </FilterLink>
    </li>
  );
}

export type TradesFilterChoices = {
  years: number[];
  clubs: ReturnType<typeof tradesListClubs>;
  perYear: ReturnType<typeof yearCounts>;
  perClub: ReturnType<typeof clubCounts>;
};

type FilterProps = {
  query: TradesListQuery;
  choices: TradesFilterChoices;
};

/** Each filter's choices, with its count under the other filter and the search. */
export function buildTradesFilterChoices(
  stories: readonly TradesListRow[],
  query: TradesListQuery
): TradesFilterChoices {
  const { search } = query;
  const found = search ? stories.filter((story) => matchesTradeSearch(story, search)) : stories;
  return {
    years: tradesListYears(stories),
    clubs: tradesListClubs(stories),
    perYear: yearCounts(found, query.club),
    perClub: clubCounts(found, query.years ?? query.year),
  };
}

/**
 * The list's filters from 1280px: a rail of years and clubs, each with its count under the other
 * filter. Changing a filter closes the preview, so the first row of the new list opens. The page puts
 * it after the list in reading order and back on the left by grid placement.
 */
export function TradesRail({ query, choices, follow }: FilterProps & { follow: Follow }) {
  const { years, clubs, perYear, perClub } = choices;
  const at = { ...query, trade: null };
  // A year link picks one year, or every year, in place of the several picked on the front page.
  const atYear = { ...at, years: undefined };
  const allYears = query.year === null && query.years === undefined;

  return (
    <nav
      aria-label="Filter the trades"
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-r border-border bg-muted px-3 py-4"
    >
      <div>
        <h2 className={`${groupHeading} px-2 pb-1`}>Order</h2>
        <ul>
          {(['newest', 'biggest'] as const).map((sort) => (
            <li key={sort}>
              <FilterLink
                to={{ ...at, sort }}
                follow={follow}
                aria-current={query.sort === sort ? 'true' : undefined}
                className={item}
              >
                <span className={`rail-label ${query.sort === sort ? marked : ''}`}>
                  {sort === 'newest' ? 'Newest first' : 'Biggest result first'}
                </span>
              </FilterLink>
            </li>
          ))}
        </ul>
      </div>
      <details open>
        <summary className={cn(disclosureSummary, groupHeading, railSummarySize)}>Year</summary>
        <ul>
          <RailLink
            to={{ ...atYear, year: null }}
            follow={follow}
            active={allYears}
            n={perYear.all}
          >
            All years
          </RailLink>
          {years.map((year) => (
            <RailLink
              key={year}
              to={{ ...atYear, year }}
              follow={follow}
              active={query.year === year || (query.years?.includes(year) ?? false)}
              n={perYear.byYear.get(year) ?? 0}
            >
              {year}
            </RailLink>
          ))}
        </ul>
      </details>
      <details open>
        <summary className={cn(disclosureSummary, groupHeading, railSummarySize)}>Club</summary>
        {query.club === null ? null : (
          <div className="px-2 pb-1">
            <FilterLink
              to={{ ...at, club: null }}
              follow={follow}
              className="inline-flex min-h-6 items-center font-display ts-small font-semibold text-primary underline underline-offset-2"
            >
              Clear
            </FilterLink>
          </div>
        )}
        <ul>
          <RailLink
            to={{ ...at, club: null }}
            follow={follow}
            active={query.club === null}
            n={perClub.all}
          >
            All clubs
          </RailLink>
          {clubs.map(({ slug, name }) => {
            return (
              <RailLink
                key={slug}
                to={{ ...at, club: slug }}
                follow={follow}
                active={query.club === slug}
                n={perClub.bySlug.get(slug) ?? 0}
              >
                <ClubSquare clubName={name} />
                <span className="truncate">{name}</span>
              </RailLink>
            );
          })}
        </ul>
      </details>
    </nav>
  );
}

/**
 * The list's filters below 1280px: selects that apply as soon as one is chosen. Without scripts it is a
 * plain form with a button.
 */
export function TradesFilterForm({ query, choices, choose }: FilterProps & { choose: Follow }) {
  const { years, clubs, perYear, perClub } = choices;
  const year = String(query.years?.join(',') ?? query.year ?? 'all');
  const club = query.club ?? '';
  const { sort } = query;
  const form = useRef<HTMLFormElement>(null);

  function read() {
    const data = new FormData(form.current!);
    const picked = String(data.get('year'));
    choose({
      ...query,
      trade: null,
      club: String(data.get('club')) || null,
      sort: data.get('sort') === 'biggest' ? 'biggest' : 'newest',
      // The several years picked on the front page are one choice, so keeping it keeps them.
      ...(picked === year
        ? {}
        : { year: picked === 'all' ? null : Number(picked), years: undefined }),
    });
  }

  useEffect(() => {
    // A menu changed before the page was ready to hear it: honour it, not the address's choice.
    const data = new FormData(form.current!);
    if (data.get('year') !== year || data.get('club') !== club || data.get('sort') !== sort) read();
    // Only when the page becomes ready; later choices arrive through onChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <form
      ref={form}
      action="/afl/trades"
      method="get"
      aria-label="Filter the trades"
      className="flex flex-wrap items-end gap-3 border-b border-border bg-muted px-4 py-3"
    >
      <label className="grid gap-1">
        <span className={label}>Year</span>
        <select name="year" value={year} onChange={read} className={fieldStyles()}>
          {query.years ? (
            <option value={query.years.join(',')}>{query.years.join(', ')}</option>
          ) : null}
          <option value="all">All years{optionCount(perYear.all)}</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
              {optionCount(perYear.byYear.get(year) ?? 0)}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        <span className={label}>Club</span>
        <select name="club" value={club} onChange={read} className={fieldStyles()}>
          <option value="">All clubs{optionCount(perClub.all)}</option>
          {clubs.map(({ slug, name }) => (
            <option key={slug} value={slug}>
              {name}
              {optionCount(perClub.bySlug.get(slug) ?? 0)}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        <span className={label}>Order</span>
        <select name="sort" value={sort} onChange={read} className={fieldStyles()}>
          <option value="newest">Newest first</option>
          <option value="biggest">Biggest result first</option>
        </select>
      </label>
      {/* The form sends only its own fields, so the search goes with them. */}
      {query.search ? <input type="hidden" name="q" value={query.search} /> : null}
      <noscript>
        <button type="submit" className={buttonStyles({ variant: 'outline', size: 'md' })}>
          Show trades
        </button>
      </noscript>
    </form>
  );
}
