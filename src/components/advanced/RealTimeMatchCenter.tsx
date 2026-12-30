'use client';

import React, { useState, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { FixtureRoundList } from '@/components/aflFixture/FixtureRoundList';
import { roundName } from '@/components/aflFixture/roundNames';
import { ZoneNote } from '@/components/aflFixture/ZoneNote';
import {
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldStyles,
  focusOutline,
  tableStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { useLiveData } from '@/hooks/useLiveData';
import type { FixtureRoundView } from '@/lib/aflFixtureView';
import { formatInTimezone, getBrowserTimeZone } from '@/lib/timezone';
import type { LegacyPlayerStat } from '@/lib/etlIntegration';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

/** One live player row: the nine league categories (null when the provider did not report one). */
interface LivePlayerRow {
  id: string;
  playerId: string | null;
  name: string;
  team: string;
  position: string;
  categories: LegacyPlayerStat['categories'];
  hitouts: number | null;
}

export default function RealTimeMatchCenter({
  round = null,
}: {
  /** The AFL round being played, or the next one; null when there is no fixture to show. */
  round?: FixtureRoundView | null;
}) {
  const [activeTab, setActiveTab] = useState<'matches' | 'live-players'>('matches');

  // Live data from ETL (polling)
  const { playerStats, liveMatches, isLive, isStale, lastUpdate, isLoading, error, refresh } =
    useLiveData();

  // Determine and memoize the user's timezone for consistent date formatting
  const timeZone = useMemo(() => getBrowserTimeZone(), []);

  // Tabs model and keyboard navigation
  const tabs = useMemo(
    () =>
      [
        { id: 'matches', label: 'Matches', count: liveMatches.length },
        { id: 'live-players', label: 'Players', count: playerStats.length },
      ] as const,
    [liveMatches.length, playerStats.length]
  );
  const tabsLength = tabs.length;
  const tabRefs = useRef<HTMLButtonElement[]>([]);
  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent, idx: number) => {
      let targetIdx = idx;
      switch (e.key) {
        case 'ArrowRight':
        case 'Right':
          targetIdx = (idx + 1) % tabsLength;
          e.preventDefault();
          break;
        case 'ArrowLeft':
        case 'Left':
          targetIdx = (idx - 1 + tabsLength) % tabsLength;
          e.preventDefault();
          break;
        case 'Home':
          targetIdx = 0;
          e.preventDefault();
          break;
        case 'End':
          targetIdx = tabsLength - 1;
          e.preventDefault();
          break;
        case 'Enter':
        case ' ': // Space
          setActiveTab(tabs[idx].id as typeof activeTab);
          return; // don't change focus
        default:
          return;
      }
      tabRefs.current[targetIdx]?.focus();
      setActiveTab(tabs[targetIdx].id as typeof activeTab);
    },
    [tabs, tabsLength, setActiveTab]
  );

  const matchesSection = (
    <div id="tabpanel-matches" role="tabpanel" aria-labelledby="tab-matches">
      {round ? (
        <>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 className="heading-card text-foreground">{roundName(round)}</h2>
            <Link href="/fixture" className={textLinkStyles}>
              All rounds
            </Link>
            {round.timesSet ? (
              <p className="w-full text-sm text-muted-foreground">
                <ZoneNote />
              </p>
            ) : null}
          </div>
          <FixtureRoundList round={round} />
        </>
      ) : (
        <EmptyState
          title="No matches to show"
          headingLevel={2}
          message="This season’s AFL fixture is not on Statly yet, or it did not load."
          action={
            <Link href="/fixture" className={buttonStyles()}>
              Open the AFL fixture
            </Link>
          }
        />
      )}
    </div>
  );

  const topPerformersSection = (
    <div id="tabpanel-live-players" role="tabpanel" aria-labelledby="tab-live-players">
      <LivePlayers players={playerStats} />
    </div>
  );

  const formattedLastUpdate = useMemo(
    () => (lastUpdate ? formatInTimezone(new Date(lastUpdate), timeZone, 'p') : ''),
    [lastUpdate, timeZone]
  );

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p className="text-muted-foreground">Live scores and player stats</p>
        <LiveStatusLine
          {...liveStatusCopy({ isLoading, error, isLive, isStale, updatedAt: formattedLastUpdate })}
          onRetry={error && !isLoading ? refresh : undefined}
        />
      </div>

      {/* 8px of padding and gap hold a chip's 7px focus ring inside the scroll strip and off its
          neighbour (Apple, Lockups: room to grow). */}
      <div
        className="flex max-w-full gap-2 overflow-x-auto overscroll-x-contain rounded-lg bg-muted p-2 mb-6"
        role="tablist"
        aria-label="Live sections"
      >
        {tabs.map((tab, idx) => (
          <button
            type="button"
            key={tab.id}
            id={`tab-${tab.id}`}
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`tabpanel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            ref={(el) => {
              if (el) tabRefs.current[idx] = el;
            }}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={chipStyles({
              picked: activeTab === tab.id,
              className: 'flex-1 justify-center',
            })}
          >
            <span>{tab.label}</span>
            {tab.count > 0 && <span className={badgeStyles()}>{tab.count}</span>}
          </button>
        ))}
      </div>

      {activeTab === 'matches' && matchesSection}
      {activeTab === 'live-players' && topPerformersSection}
    </div>
  );
}

interface LiveStatusCopy {
  /** Read out when it changes; the time is left out so an update is not announced every poll. */
  label: string;
  detail?: string;
  live?: boolean;
}

/**
 * The Match Centre's status, kept honest (Apple HIG, Live-viewing apps: live content looks live).
 * "Live" only while stats keep arriving; a feed that has gone quiet or a read that failed says so,
 * with the time of the newest data still on screen.
 */
export function liveStatusCopy({
  isLoading,
  error,
  isLive,
  isStale,
  updatedAt,
}: {
  isLoading: boolean;
  error: string | null;
  isLive: boolean;
  isStale?: boolean;
  /** The newest stat's time, formatted; empty before the first stat arrives. */
  updatedAt: string;
}): LiveStatusCopy {
  if (isLoading) return { label: 'Loading…' };
  if (error) {
    return updatedAt
      ? { label: 'Couldn’t refresh live data', detail: `showing data from ${updatedAt}` }
      : { label: 'Couldn’t load live data' };
  }
  if (!isLive) return { label: 'Not live' };
  if (isStale) return { label: 'Live data delayed', detail: `last update ${updatedAt}` };
  return {
    label: 'Live',
    detail: updatedAt ? `updated ${updatedAt}` : 'no stats yet',
    live: true,
  };
}

function LiveStatusLine({
  label,
  detail,
  live,
  onRetry,
}: LiveStatusCopy & { onRetry?: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
      {live ? <span aria-hidden="true" className="size-2 rounded-full bg-status-live" /> : null}
      <span
        role="status"
        aria-atomic="true"
        className={live ? 'font-semibold text-status-live' : 'font-medium text-foreground'}
      >
        {label}
      </span>
      {detail ? <span>· {detail}</span> : null}
      {onRetry ? (
        <button type="button" onClick={onRetry} className={textLinkStyles}>
          Retry
        </button>
      ) : null}
    </p>
  );
}

/** Every player in the matches being played, by name, with a search to find one. */
function LivePlayers({ players }: { players: readonly LivePlayerRow[] }) {
  const [query, setQuery] = useState('');
  const sorted = useMemo(
    () => [...players].sort((a, b) => a.name.localeCompare(b.name, 'en-AU')),
    [players]
  );

  if (players.length === 0) {
    return (
      <EmptyState
        title="No live player stats"
        headingLevel={2}
        message="Player stats appear here while an AFL match is being played."
        action={
          <Link href="/players" className={buttonStyles()}>
            Open the player list
          </Link>
        }
      />
    );
  }

  const term = query.trim().toLowerCase();
  const shown = term
    ? sorted.filter((player) => `${player.name} ${player.team}`.toLowerCase().includes(term))
    : sorted;

  return (
    <div className="space-y-4">
      <input
        type="search"
        enterKeyHint="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search live players by name or club"
        placeholder="Search by name or club"
        className={cn(fieldStyles(), 'sm:max-w-sm')}
      />
      <p role="status" className={shown.length > 0 ? 'sr-only' : 'text-sm text-muted-foreground'}>
        {shown.length > 0
          ? `${shown.length} of ${players.length} players`
          : 'No live player matches that search.'}
      </p>
      {shown.length > 0 ? <LivePlayersTable players={shown} /> : null}
    </div>
  );
}

/**
 * Players by ten stats read best as one table (Apple HIG, Lists and tables): one heading per
 * stat instead of a label under every number, and the player name pinned on sideways scroll.
 */
function LivePlayersTable({ players }: { players: readonly LivePlayerRow[] }) {
  return (
    <div
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
      tabIndex={0}
      role="region"
      aria-label="Live player stats"
      className={cn(tableStyles.frame, focusOutline)}
    >
      <table className={tableStyles.table}>
        <caption className="sr-only">Live player stats in the nine league categories</caption>
        <thead>
          <tr className={tableStyles.headRow}>
            <th scope="col" className={cn(tableStyles.th, 'sticky left-0 z-10 bg-muted')}>
              Player
            </th>
            {REAL_DATA_NINE_CATEGORY_PRESET.map((key) => (
              <th key={key} scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-3')}>
                <abbr title={FANTASY_CATEGORIES[key].label} className="no-underline">
                  {FANTASY_CATEGORIES[key].shortLabel}
                </abbr>
              </th>
            ))}
            <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-3')}>
              <abbr title="Hit-outs" className="no-underline">
                HO
              </abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {players.map((p) => (
            <tr key={p.id} className={tableStyles.row}>
              <th
                scope="row"
                className={cn(
                  tableStyles.td,
                  'sticky left-0 z-[1] bg-card text-left font-normal shadow-[1px_0_0_0_var(--border)]'
                )}
              >
                {p.playerId ? (
                  <Link
                    href={`/players/${encodeURIComponent(p.playerId)}`}
                    className={textLinkStyles}
                  >
                    {p.name}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">{p.name}</span>
                )}
                <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <span>{p.team}</span>
                  {p.position ? <span className={badgeStyles()}>{p.position}</span> : null}
                </span>
              </th>
              {REAL_DATA_NINE_CATEGORY_PRESET.map((key) => (
                <td key={key} className={cn(tableStyles.td, tableStyles.number, 'px-3')}>
                  {p.categories[key] ?? '-'}
                </td>
              ))}
              <td className={cn(tableStyles.td, tableStyles.number, 'px-3')}>{p.hitouts ?? '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
