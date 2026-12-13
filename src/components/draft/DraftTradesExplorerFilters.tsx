'use client';

import { useId } from 'react';
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react';
import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import { draftHubSubtlePanelClass } from '@/components/draft/draftHubChrome';
import { SearchField } from '@/components/ui/SearchField';
import {
  buttonStyles,
  fieldLabelStyles,
  fieldStyles,
  floatingStyles,
  menuItemStyles,
  noTilt,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { DraftTradesExplorerState } from './useDraftTradesExplorerState';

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
    clubOptions,
    hasClearableFilters,
    newerYear,
    olderYear,
    selectedClubLabel,
    clearFilters,
    setYear,
    setClub,
    setType,
  } = explorer;
  const yearSelectId = useId();

  return (
    <div className={`${draftHubSubtlePanelClass} mt-4 p-4`}>
      <div className="mb-4 flex flex-col gap-2 border-b border-border pb-4 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-muted-foreground">Refine results</p>
          <h3 className="mt-1 text-lg font-semibold text-foreground">Narrow the market fast</h3>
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
          <span className="text-sm font-medium" id="draft-trades-club-filter-label">
            Club
          </span>
          <Listbox value={selectedClub} onChange={setClub}>
            <div className="relative">
              <ListboxButton
                aria-labelledby="draft-trades-club-filter-label draft-trades-club-filter-value"
                className={cn(fieldStyles(), 'flex items-center justify-between gap-2 text-left')}
              >
                <span
                  id="draft-trades-club-filter-value"
                  className="flex min-w-0 flex-1 items-center gap-2"
                >
                  {selectedClub ? (
                    <>
                      <DraftTeamLogo
                        team={selectedClubLabel}
                        size={20}
                        withCircle
                        decorative
                        className="shrink-0 bg-background"
                      />
                      <span className="truncate">{selectedClubLabel}</span>
                    </>
                  ) : (
                    <span className="truncate text-field-foreground/80">All clubs</span>
                  )}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground" aria-hidden>
                  ▾
                </span>
              </ListboxButton>
              <ListboxOptions
                portal
                anchor="bottom start"
                transition
                className={cn(
                  floatingStyles(),
                  'z-[120] mt-2 max-h-72 w-[var(--button-width)] min-w-[16rem] origin-top overflow-auto p-2 transition duration-150 ease-out [--anchor-gap:0.5rem] focus:outline-none data-closed:scale-95 data-closed:opacity-0'
                )}
              >
                <ListboxOption value="" className={cn(menuItemStyles(), 'cursor-pointer gap-2')}>
                  {({ selected }) => (
                    <>
                      <span
                        className="inline-flex size-5 shrink-0 items-center justify-center border border-dashed border-border bg-muted/50 text-xs font-semibold text-muted-foreground"
                        aria-hidden
                      >
                        —
                      </span>
                      <span className="truncate">All clubs</span>
                      <span
                        className={`ml-auto text-xs font-semibold ${
                          selected ? '' : 'text-transparent'
                        }`}
                        aria-hidden
                      >
                        Selected
                      </span>
                    </>
                  )}
                </ListboxOption>
                {clubOptions.map((club) => (
                  <ListboxOption
                    key={club.slug}
                    value={club.slug}
                    className={cn(menuItemStyles(), 'cursor-pointer gap-2')}
                  >
                    {({ selected }) => (
                      <>
                        <DraftTeamLogo
                          team={club.name}
                          size={20}
                          withCircle
                          decorative
                          className="shrink-0 bg-background"
                        />
                        <span className="truncate">{club.name}</span>
                        <span
                          className={`ml-auto text-xs font-semibold ${
                            selected ? '' : 'text-transparent'
                          }`}
                          aria-hidden
                        >
                          Selected
                        </span>
                      </>
                    )}
                  </ListboxOption>
                ))}
              </ListboxOptions>
            </div>
          </Listbox>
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
