'use client';

import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react';

import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import { floatingStyles, menuItemStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { ClubFilterFace, clubFilterButtonProps } from './DraftTradesClubFilterFace';
import type { DraftTradesExplorerState } from './useDraftTradesExplorerState';

/** Club filter with each club's logo beside its name. */
export function DraftTradesClubFilter({ explorer }: { explorer: DraftTradesExplorerState }) {
  const { selectedClub, selectedClubLabel, clubOptions, setClub } = explorer;

  return (
    <Listbox value={selectedClub} onChange={setClub}>
      <div className="relative">
        <ListboxButton {...clubFilterButtonProps(selectedClubLabel)}>
          <ClubFilterFace selectedClub={selectedClub} label={selectedClubLabel} />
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
                  className={`ml-auto text-xs font-semibold ${selected ? '' : 'text-transparent'}`}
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
  );
}
