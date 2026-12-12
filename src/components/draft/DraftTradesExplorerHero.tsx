'use client';

import Link from 'next/link';
import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import {
  draftHubClubLogoStripOrder,
  draftHubHeroShellClass,
  draftHubSectionPillClass,
  draftHubSkyPillClass,
} from '@/components/draft/draftHubChrome';
import { badgeStyles, buttonStyles, kbdStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { filterBadgeTone } from './draftTradesExplorerHelpers';
import { DraftTradesExplorerFilters } from './DraftTradesExplorerFilters';
import type { DraftTradesExplorerState } from './useDraftTradesExplorerState';

/** Explorer header: intro, export, club strip, result tiles and filters. */
export function DraftTradesExplorerHero({ explorer }: { explorer: DraftTradesExplorerState }) {
  const {
    year,
    queryInput,
    selectedClub,
    selectedType,
    filteredTrades,
    filteredSummary,
    filteredClubCount,
    exportParams,
    selectedClubLabel,
  } = explorer;

  return (
    <div className={draftHubHeroShellClass}>
      <div className="mb-5 flex flex-col gap-5 border-b border-border pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold text-primary/80">Trade explorer</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
            Research the AFL trade market with list and detail in sync
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
            Filter by season, club, and asset profile, then keep the selected trade open in the
            detail rail while you continue scanning the market. The goal is fast historical research
            without losing list context.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className={draftHubSectionPillClass}>Persistent detail rail</span>
            <span className={draftHubSectionPillClass}>Season and club filters</span>
            <span className={draftHubSectionPillClass}>CSV export</span>
          </div>
          <div
            className="mt-4 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground"
            role="note"
          >
            <span>Keyboard:</span>
            <kbd className={kbdStyles}>j</kbd>
            <span className="text-muted-foreground/70" aria-hidden="true">
              /
            </span>
            <kbd className={kbdStyles}>k</kbd>
            <span>move through the index.</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <a
            href={`/api/draft-trades/export?${exportParams.toString()}`}
            className={buttonStyles({ variant: 'primary', size: 'sm' })}
          >
            Export CSV
          </a>
          <Link
            href="/draft/clubs"
            className={cn(buttonStyles({ variant: 'outline', size: 'sm' }), 'bg-background/85')}
          >
            Club directory
          </Link>
          <span className={draftHubSkyPillClass}>{`Season ${year}`}</span>
        </div>
      </div>

      <div
        className="bg-background/60 p-3 ring-1 ring-border md:p-3.5"
        aria-label="AFL club marks referenced in historical exchange data"
      >
        <p className="sr-only">
          Club logos for all current AFL teams plus Fitzroy for merged-era historical trades.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start sm:gap-2.5 md:gap-3">
          {draftHubClubLogoStripOrder.map((name) => (
            <span key={name} className="inline-flex" title={name}>
              <DraftTeamLogo
                team={name}
                size={28}
                withCircle
                decorative
                className="bg-background"
              />
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <div className="border border-border bg-card/85 p-4">
          <p className="text-xs font-semibold text-muted-foreground">Trades in view</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
            {filteredTrades.length}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Current result set after filters and search.
          </p>
        </div>
        <div className="border border-border bg-card/85 p-4">
          <p className="text-xs font-semibold text-muted-foreground">Clubs represented</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
            {filteredClubCount}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Distinct clubs appearing across the visible trades.
          </p>
        </div>
        <div className="border border-border bg-card/85 p-4">
          <p className="text-xs font-semibold text-muted-foreground">Club sides</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
            {filteredSummary.parties}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Total participating sides across the visible deals.
          </p>
        </div>
        <div className="border border-border bg-card/85 p-4">
          <p className="text-xs font-semibold text-muted-foreground">Assets moved</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
            {filteredSummary.assets}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Players and picks included in the visible trades.
          </p>
        </div>
      </div>

      <DraftTradesExplorerFilters explorer={explorer} />

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span
          className={badgeStyles({ tone: filterBadgeTone('meta') })}
          suppressHydrationWarning
        >{`${filteredTrades.length} trades in view`}</span>
        <span className={badgeStyles({ tone: filterBadgeTone('meta') })}>{`Season ${year}`}</span>
        {selectedClub && (
          <span className={badgeStyles({ tone: filterBadgeTone('club'), caps: false })}>
            Club: {selectedClubLabel}
          </span>
        )}
        {selectedType && (
          <span className={badgeStyles({ tone: filterBadgeTone('type') })}>
            Type: {selectedType}
          </span>
        )}
        {queryInput && (
          <span className={badgeStyles({ tone: filterBadgeTone('query'), caps: false })}>
            Query: {queryInput}
          </span>
        )}
      </div>
    </div>
  );
}
