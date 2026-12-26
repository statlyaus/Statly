import Link from 'next/link';

import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { cn } from '@/lib/utils';

import { ClubSquare } from './ClubBadge';
import { ApplyOnChangeForm } from './ApplyOnChangeForm';
import { FilterPending } from './FilterPending';
import { OptionCount } from './SearchCounted';
import {
  matchesTradeSearch,
  tradesListClubs,
  tradesListHref,
  tradesListYears,
  type TradesListQuery,
} from './tradesListQuery';
import { clubCounts, yearCounts } from './tradesPreviewModel';

// The rail shows only from xl (desktop), so its group rows stay 24px, the style guide's floor away from
// phones; twMerge lets this replace the recipe's 44px.
const railSummarySize = 'min-h-6 px-2 py-1';
const label = 'font-display ts-small font-bold tracking-[0.1em] text-muted-foreground uppercase';
/** Group headings in the filter rail: Apple's Labels and the style guide keep these out of capitals. */
const groupHeading = 'font-display ts-small font-bold text-muted-foreground';
// `rail-item` and `rail-label` carry the hover underline and the pending mark (tradeStory.css). The
// rows stack with no gap, so the focus ring sits inside each one (`ts-inset-focus`).
const item =
  'rail-item ts-inset-focus flex min-h-6 items-center justify-between gap-2 px-2 font-display ts-small font-medium transition-colors duration-100 hover:bg-card active:bg-border aria-[current=true]:font-extrabold';
// The current place is heavier type and a 3px cobalt underline (style guide, "Navigation"); sun is
// kept for the previewed trade, the one "yours and now" on the screen.
const marked = 'underline decoration-primary decoration-[3px] underline-offset-4';
const count = 'rail-count font-sans text-muted-foreground tabular-nums';

function RailLink({
  href,
  active,
  children,
  n,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
  n: number;
}) {
  return (
    <li>
      <Link
        href={href}
        prefetch={false}
        aria-current={active ? 'true' : undefined}
        className={item}
      >
        <span className={`rail-label flex min-w-0 items-center gap-1.5 ${active ? marked : ''}`}>
          {children}
        </span>
        <span className={count}>{n}</span>
        <FilterPending />
      </Link>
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
  stories: readonly AflTradeStorySampleSummary[];
  query: TradesListQuery;
  choices?: TradesFilterChoices;
};

/** Each filter's choices, with its count under the other filter and the search. */
export function buildTradesFilterChoices(
  stories: readonly AflTradeStorySampleSummary[],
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
export function TradesRail({ stories, query, choices }: FilterProps) {
  const { years, clubs, perYear, perClub } = choices ?? buildTradesFilterChoices(stories, query);
  const at = { ...query, trade: null };
  // A year link picks one year, or every year, in place of the several picked on the front page.
  const atYear = { ...at, years: undefined };
  const allYears = query.year === null && query.years === undefined;

  return (
    <nav
      aria-label="Filter the trades"
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-r border-border bg-muted px-3 py-4"
    >
      <div className="rail-group">
        <h2 className={`${groupHeading} px-2 pb-1`}>Order</h2>
        <ul>
          {(['newest', 'biggest'] as const).map((sort) => (
            <li key={sort}>
              <Link
                href={tradesListHref({ ...at, sort })}
                prefetch={false}
                aria-current={query.sort === sort ? 'true' : undefined}
                className={item}
              >
                <span className={`rail-label ${query.sort === sort ? marked : ''}`}>
                  {sort === 'newest' ? 'Newest first' : 'Biggest result first'}
                </span>
                <FilterPending />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <details open className="rail-group">
        <summary className={cn(disclosureSummary, groupHeading, railSummarySize)}>Year</summary>
        <ul>
          <RailLink
            href={tradesListHref({ ...atYear, year: null })}
            active={allYears}
            n={perYear.all}
          >
            All years
          </RailLink>
          {years.map((year) => (
            <RailLink
              key={year}
              href={tradesListHref({ ...atYear, year })}
              active={query.year === year || (query.years?.includes(year) ?? false)}
              n={perYear.byYear.get(year) ?? 0}
            >
              {year}
            </RailLink>
          ))}
        </ul>
      </details>
      <details open className="rail-group">
        <summary className={cn(disclosureSummary, groupHeading, railSummarySize)}>Club</summary>
        {query.club === null ? null : (
          <div className="px-2 pb-1">
            <Link
              href={tradesListHref({ ...at, club: null })}
              prefetch={false}
              className="inline-flex min-h-6 items-center font-display ts-small font-semibold text-primary underline underline-offset-2"
            >
              Clear
              <FilterPending />
            </Link>
          </div>
        )}
        <ul>
          <RailLink
            href={tradesListHref({ ...at, club: null })}
            active={query.club === null}
            n={perClub.all}
          >
            All clubs
          </RailLink>
          {clubs.map(({ slug, name }) => {
            return (
              <RailLink
                key={slug}
                href={tradesListHref({ ...at, club: slug })}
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
 * The list's filters below 1280px: two selects that apply as soon as one is chosen. Without scripts
 * it is a plain form with a button.
 */
export function TradesFilterForm({ stories, query, choices }: FilterProps) {
  const { years, clubs, perYear, perClub } = choices ?? buildTradesFilterChoices(stories, query);
  const year = String(query.years?.join(',') ?? query.year ?? 'all');
  const club = query.club ?? '';
  const sort = query.sort;

  return (
    <ApplyOnChangeForm
      action="/afl/trades"
      values={{ year, club, sort }}
      aria-label="Filter the trades"
      className="flex flex-wrap items-end gap-3 border-b border-border bg-muted px-4 py-3"
    >
      <label className="grid gap-1">
        <span className={label}>Year</span>
        <select name="year" defaultValue={year} className={fieldStyles()}>
          {query.years ? (
            <option value={query.years.join(',')}>{query.years.join(', ')}</option>
          ) : null}
          <option value="all">
            All years
            <OptionCount n={perYear.all} />
          </option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
              <OptionCount n={perYear.byYear.get(year) ?? 0} />
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        <span className={label}>Club</span>
        <select name="club" defaultValue={club} className={fieldStyles()}>
          <option value="">
            All clubs
            <OptionCount n={perClub.all} />
          </option>
          {clubs.map(({ slug, name }) => (
            <option key={slug} value={slug}>
              {name}
              <OptionCount n={perClub.bySlug.get(slug) ?? 0} />
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        <span className={label}>Order</span>
        <select name="sort" defaultValue={sort} className={fieldStyles()}>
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
    </ApplyOnChangeForm>
  );
}
