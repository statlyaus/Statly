'use client';

import React, { useState, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import Badge from '@/components/ui/Badge';
import {
  badgeStyles,
  chipStyles,
  focusOutline,
  tableStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { useLiveData } from '@/hooks/useLiveData';
import { formatInTimezone, getBrowserTimeZone } from '@/lib/timezone';
import type { LegacyPlayerStat } from '@/lib/etlIntegration';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

// Types
interface RealTimeMatchCenterProps {
  favoriteTeams?: string[];
}

/** One live player row: the nine league categories (null when the provider did not report one). */
interface LivePlayerRow {
  id: string;
  name: string;
  team: string;
  position: string;
  categories: LegacyPlayerStat['categories'];
  hitouts: number | null;
}

export default function RealTimeMatchCenter({
  favoriteTeams: _favoriteTeams = [],
}: RealTimeMatchCenterProps) {
  const [activeTab, setActiveTab] = useState<'matches' | 'live-players'>('matches');

  // Live data from ETL (polling)
  const { playerStats, liveMatches, isLive, isStale, lastUpdate, isLoading, error, refresh } =
    useLiveData({
      enablePolling: true,
      transformToLegacy: true,
    });

  // Determine and memoize the user's timezone for consistent date formatting
  const timeZone = useMemo(() => getBrowserTimeZone(), []);

  // Tabs model and keyboard navigation
  const tabs = useMemo(
    () =>
      [
        { id: 'matches', label: 'Live Matches', count: liveMatches.length },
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
    <motion.div
      key="matches"
      id="tabpanel-matches"
      role="tabpanel"
      aria-labelledby="tab-matches"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-6"
    >
      {liveMatches.length > 0 ? (
        <div>
          <h2 className="text-xl font-semibold text-foreground mb-4">Live now</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {liveMatches.map((m) => (
              <motion.div
                key={`${m.home_team}-${m.away_team}-${m.start_time_utc}`}
                layout
                className="bg-card rounded-lg border-2 p-4"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className={badgeStyles({ tone: 'live' })}>Live</span>
                    <span className="text-sm text-muted-foreground">
                      {formatInTimezone(new Date(m.start_time_utc), timeZone)}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-3 items-center gap-4">
                  <div className="text-right">
                    <div className="font-semibold text-foreground">{m.home_team}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-muted-foreground text-sm">vs</div>
                  </div>
                  <div className="text-left">
                    <div className="font-semibold text-foreground">{m.away_team}</div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      ) : (
        <div className="text-center py-12">
          <div className="text-muted-foreground text-lg mb-2">No live matches</div>
          <div className="text-muted-foreground">
            Check back during the AFL season for live updates
          </div>
        </div>
      )}
    </motion.div>
  );

  const topPerformersSection = (
    <motion.div
      key="live-players"
      id="tabpanel-live-players"
      role="tabpanel"
      aria-labelledby="tab-live-players"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
    >
      <LivePlayersTable players={playerStats.slice(0, 12)} />
    </motion.div>
  );

  const formattedLastUpdate = useMemo(
    () => (lastUpdate ? formatInTimezone(new Date(lastUpdate), timeZone, 'p') : ''),
    [lastUpdate, timeZone]
  );

  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-3xl font-bold text-foreground">Live Match Centre</h2>
          <p className="text-muted-foreground mt-1">Real-time scores and fantasy updates</p>
        </div>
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
            {tab.count > 0 && (
              <Badge variant="secondary" size="sm">
                {tab.count}
              </Badge>
            )}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'matches' && matchesSection}
        {activeTab === 'live-players' && topPerformersSection}
      </AnimatePresence>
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

/**
 * Twelve players by ten stats read best as one table (Apple HIG, Lists and tables): one heading per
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
                <Link href={`/players/${encodeURIComponent(p.id)}`} className={textLinkStyles}>
                  {p.name}
                </Link>
                <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <span>{p.team}</span>
                  {p.position ? (
                    <Badge variant="outline" size="sm">
                      {p.position}
                    </Badge>
                  ) : null}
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
