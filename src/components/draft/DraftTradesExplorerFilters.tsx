'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { draftHubSubtlePanelClass } from '@/components/draft/draftHubChrome';
import { SearchField } from '@/components/ui/SearchField';
import { buttonStyles, fieldLabelStyles, fieldStyles, noTilt } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { ClubFilterFace, clubFilterButtonProps } from './DraftTradesClubFilterFace';
import type { DraftTradesExplorerState } from './useDraftTradesExplorerState';

type ClubFilterMenu = typeof import('./DraftTradesClubFilter').DraftTradesClubFilter;

/** The club filter looks finished at once; its menu loads after the page works, not before. */
function ClubFilter({ explorer }: { explorer: DraftTradesExplorerState }) {
  const [menu, setMenu] = useState<{ Menu: ClubFilterMenu; focused: boolean } | null>(null);
  const container = useRef<HTMLDivElement>(null);
  // A failed download leaves the button, and a tap tries again.
  const loadMenu = useCallback(() => {
    import('./DraftTradesClubFilter').then(
      (module) =>
        setMenu({
          Menu: module.DraftTradesClubFilter,
          focused: Boolean(container.current?.contains(document.activeElement)),
        }),
      () => undefined
    );
  }, []);
  useEffect(loadMenu, [loadMenu]);
  // The menu brings its own button, so keyboard focus moves over to it.
  useEffect(() => {
    if (menu?.focused) container.current?.querySelector('button')?.focus();
  }, [menu]);

  return (
    <div ref={container} className="contents">
      {menu ? (
        <menu.Menu explorer={explorer} />
      ) : (
        <button
          type="button"
          {...clubFilterButtonProps(explorer.selectedClubLabel)}
          onClick={loadMenu}
        >
          <ClubFilterFace selectedClub={explorer.selectedClub} label={explorer.selectedClubLabel} />
        </button>
      )}
    </div>
  );
}

/** Season, club, asset-type and search filters for the trade explorer. */
export function DraftTradesExplorerFilters({ explorer }: { explorer: DraftTradesExplorerState }) {
  const {
    year,
    yearOptions,
    queryInput,
    setQueryInput,
    selectedClub,
    q,
    selectedType,
    hasClearableFilters,
    newerYear,
    olderYear,
    clearFilters,
    setYear,
    setType,
  } = explorer;
  const yearSelectId = useId();

  return (
    <div className={`${draftHubSubtlePanelClass} mt-4 p-4`}>
      <div className="mb-4 flex flex-col gap-2 border-b border-border pb-4 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-muted-foreground">Refine results</p>
          <h3 className="heading-card mt-1 text-foreground">Narrow the market fast</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Use season, club, type, and search together to reduce the trade index to the exact slice
            you want to inspect.
          </p>
        </div>
        <div className="text-xs text-muted-foreground">
          {selectedClub || selectedType || q
            ? 'Filters are active on this result set.'
            : 'Showing the full season index.'}
        </div>
      </div>

      {/* Every control in this row is 44px tall (Apple, Lockups: same size in a row). */}
      <div className="grid gap-3 md:grid-cols-6 md:items-end">
        <div className={fieldLabelStyles}>
          <label htmlFor={yearSelectId} className="text-sm font-medium">
            Year
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={cn(buttonStyles({ variant: 'outline' }), 'size-11 shrink-0 px-0')}
              onClick={() => olderYear && setYear(olderYear)}
              disabled={!olderYear}
              aria-label="Go to older year"
            >
              ◀
            </button>
            <select
              id={yearSelectId}
              className={cn(fieldStyles(), 'w-full')}
              value={String(year)}
              onChange={(event) => setYear(Number.parseInt(event.target.value, 10))}
            >
              {yearOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={cn(buttonStyles({ variant: 'outline' }), 'size-11 shrink-0 px-0')}
              onClick={() => newerYear && setYear(newerYear)}
              disabled={!newerYear}
              aria-label="Go to newer year"
            >
              ▶
            </button>
          </div>
        </div>

        <div className={fieldLabelStyles}>
          <span className="text-sm font-medium">Club</span>
          <ClubFilter explorer={explorer} />
        </div>

        <label className={fieldLabelStyles}>
          <span className="text-sm font-medium">Type</span>
          <select
            className={cn(fieldStyles(), 'w-full')}
            value={selectedType}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="">All types</option>
            <option value="player">Players</option>
            <option value="pick">Picks</option>
            <option value="future_pick">Future picks</option>
          </select>
        </label>

        <label
          htmlFor="draft-trades-explorer-search"
          className={cn(fieldLabelStyles, 'md:col-span-2')}
        >
          <span className="text-sm font-medium">Search</span>
          <SearchField
            id="draft-trades-explorer-search"
            placeholder="Search by trade title or club..."
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
          />
        </label>

        <div className={fieldLabelStyles}>
          <span className="text-sm font-medium max-md:hidden" aria-hidden="true">
            &nbsp;
          </span>
          <button
            type="button"
            className={cn(buttonStyles({ variant: 'outline' }), noTilt, 'w-full shrink-0')}
            onClick={clearFilters}
            disabled={!hasClearableFilters}
            aria-label="Clear filters: club, type, search and open trade. The season stays."
          >
            Clear filters
          </button>
        </div>
      </div>
    </div>
  );
}
