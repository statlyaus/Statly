'use client';

import { Check, ChevronDown } from 'lucide-react';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { useLeagueSwitcher } from './useLeagueSwitcher';

export default function LeagueSwitcher({
  triggerClassName,
  panelGap,
}: {
  /** The header bar passes its own hover fill; the white menu keeps the button's. */
  readonly triggerClassName?: string;
  /** The header bar passes its own, which clears the bar. */
  readonly panelGap?: number;
} = {}) {
  const {
    leagues,
    filteredLeagues,
    loading,
    loadFailed,
    isOpen,
    query,
    setQuery,
    currentId,
    buttonLabel,
    handleOpenChange,
    handleChooseLeague,
    handleSearchKeyDown,
    retryLoad,
  } = useLeagueSwitcher();

  return (
    <div className="relative inline-flex items-center gap-2">
      <Popover open={isOpen} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 gap-1.5 px-2.5', triggerClassName)}
        >
          <span className="max-w-[140px] truncate 2xl:max-w-[180px]">{buttonLabel}</span>
          <ChevronDown
            className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </PopoverTrigger>
        <PopoverContent
          aria-label="Select league"
          gap={panelGap}
          className="w-[min(20rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] min-w-0 p-0"
        >
          <Command>
            <div className="p-2">
              <label htmlFor="league-switcher-search" className="sr-only">
                Search leagues
              </label>
              <CommandInput
                id="league-switcher-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search leagues"
              />
            </div>
            <CommandList>
              {loading ? (
                <CommandEmpty>Loading leagues…</CommandEmpty>
              ) : loadFailed ? (
                <div role="alert" className="space-y-2 px-3 py-4 text-sm">
                  <p className="text-foreground">Could not load your leagues.</p>
                  <button
                    type="button"
                    onClick={retryLoad}
                    className="rounded-md border border-border px-3 py-1.5 font-semibold text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
                  >
                    Try again
                  </button>
                </div>
              ) : filteredLeagues.length === 0 ? (
                <CommandEmpty>
                  {leagues.length === 0 ? 'No leagues found' : 'No matches found'}
                </CommandEmpty>
              ) : (
                <CommandGroup>
                  {filteredLeagues.map((league) => {
                    const isActive = league.id === currentId;
                    return (
                      <CommandItem
                        key={league.id}
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => handleChooseLeague(league.id)}
                      >
                        <span className="truncate">{league.name}</span>
                        {isActive ? (
                          <Check aria-hidden="true" className="ml-auto h-4 w-4 shrink-0" />
                        ) : null}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
