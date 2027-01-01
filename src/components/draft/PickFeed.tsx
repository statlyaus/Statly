'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Clock3, Sparkles, User, Star } from 'lucide-react';

import { SketchClub } from '@/components/ui/SketchClub';
import { buttonStyles, chipStyles } from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import { cn } from '@/lib/utils';

interface DraftPlayer {
  id: string;
  name: string;
  position: string;
  club: string;
}

interface Pick {
  id: string;
  overall: number;
  round: number;
  slot: number;
  player: DraftPlayer;
  member: {
    id: string;
    displayName: string;
  };
  auto: boolean;
  isKeeper?: boolean;
  madeAt: string;
}

interface DraftParticipant {
  slot: number;
  member: {
    id: string;
    userId: string;
    displayName: string;
    email: string;
  };
}

interface PickFeedProps {
  picks: Pick[];
  participants: DraftParticipant[];
  userMemberId: string;
  watchlistPlayerIds?: string[];
  className?: string;
  contentId?: string;
  /** The league's IANA timezone; pick times are shown in it. */
  timeZone?: string;
}

type FilterType = 'all' | 'my-picks' | 'watchlist';

/** Within this many pixels of the top, the reader is watching the newest picks. */
const NEAR_TOP_PX = 48;

function isNearTop(element: HTMLElement): boolean {
  return element.scrollTop <= NEAR_TOP_PX;
}

export default function PickFeed({
  picks,
  participants,
  userMemberId,
  watchlistPlayerIds = [],
  className = '',
  contentId = 'pick-feed-content',
  timeZone,
}: PickFeedProps) {
  const [filter, setFilter] = useState<FilterType>('all');
  const [newPickCount, setNewPickCount] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Filter picks based on selected filter
  const filteredPicks = useMemo(() => {
    const sortedPicks = [...picks].sort((a, b) => b.overall - a.overall); // Most recent first

    switch (filter) {
      case 'my-picks':
        return sortedPicks.filter((pick) => pick.member.id === userMemberId);
      case 'watchlist':
        return sortedPicks.filter((pick) => watchlistPlayerIds.includes(pick.player.id));
      default:
        return sortedPicks;
    }
  }, [picks, filter, userMemberId, watchlistPlayerIds]);

  // Get original slot owner display name
  const getSlotParticipant = (slot: number) => participants.find((p) => p.slot === slot);

  // Resolve the team that actually made the pick, plus original slot attribution when traded
  const getPickAttribution = (pick: Pick) => {
    const slotParticipant = getSlotParticipant(pick.slot);
    const slotTeamName = slotParticipant?.member.displayName || `Team ${pick.slot}`;
    const ownerName = pick.member.displayName || slotTeamName;
    const isTraded = Boolean(slotParticipant && slotParticipant.member.id !== pick.member.id);
    return { ownerName, tradedFromName: isTraded ? slotTeamName : null };
  };

  // Check if pick is mine
  const isMyPick = (pick: Pick) => pick.member.id === userMemberId;

  // Check if pick was from watchlist
  const isWatchlistPick = (pick: Pick) => watchlistPlayerIds.includes(pick.player.id);

  const getPickCardClasses = (pick: Pick) => {
    if (isMyPick(pick)) {
      return 'border-primary bg-primary/10';
    }

    if (isWatchlistPick(pick)) {
      return 'border-primary bg-accent';
    }

    return 'border-border bg-card hover:bg-accent/50';
  };

  // Format time ago
  const formatTimeAgo = (dateString: string) => {
    const now = new Date();
    const pickTime = new Date(dateString);
    const diffMs = now.getTime() - pickTime.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    return pickTime.toLocaleDateString('en-AU');
  };

  // Newest picks are at the top. A reader there sees each pick arrive; a reader scrolled down to
  // older picks keeps their place and gets a button back to the newest (Apple HIG, Live-viewing
  // apps: easy to return to the current moment). The feed opts out of browser scroll anchoring so
  // this is the only thing that moves it.
  const newestOverall = picks.reduce((newest, pick) => Math.max(newest, pick.overall), 0);
  const seenNewestRef = useRef(newestOverall);
  const lastScrollHeightRef = useRef(0);
  useLayoutEffect(() => {
    const element = scrollRef.current;
    const seenNewest = seenNewestRef.current;
    seenNewestRef.current = newestOverall;
    if (!element) return;
    const previousHeight = lastScrollHeightRef.current;
    lastScrollHeightRef.current = element.scrollHeight;

    const arrived = filteredPicks.filter((pick) => pick.overall > seenNewest).length;
    if (arrived === 0) return;
    if (isNearTop(element)) {
      element.scrollTop = 0;
    } else {
      element.scrollTop += element.scrollHeight - previousHeight;
      setNewPickCount((count) => count + arrived);
    }
  }, [newestOverall, filteredPicks]);

  useLayoutEffect(() => {
    if (scrollRef.current) {
      lastScrollHeightRef.current = scrollRef.current.scrollHeight;
    }
  });

  function showNewestPicks(): void {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      // The button goes away, so keyboard focus moves to the newest picks instead of the page.
      scrollRef.current.focus();
    }
    setNewPickCount(0);
  }

  const filterOptions = [
    { key: 'all' as FilterType, label: 'All', count: picks.length },
    {
      key: 'my-picks' as FilterType,
      label: 'Mine',
      count: picks.filter((pick) => pick.member.id === userMemberId).length,
    },
    {
      key: 'watchlist' as FilterType,
      label: 'Watchlist',
      count: picks.filter((pick) => watchlistPlayerIds.includes(pick.player.id)).length,
    },
  ];

  return (
    <aside
      className={cn(
        'flex h-full min-h-0 flex-col overflow-hidden border border-border bg-card text-card-foreground',
        className
      )}
      aria-label="Pick feed"
    >
      <div className="shrink-0 border-b border-border bg-muted px-4 py-4 max-md:bg-transparent max-md:py-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 max-md:hidden text-[0.6875rem] font-semibold uppercase tracking-normal text-muted-foreground">
              <Clock3 aria-hidden="true" className="size-3.5" />
              Draft Flow
            </div>
            <h3 className="heading-card mt-2 text-foreground max-md:mt-0">Pick feed</h3>
            <p className="mt-1 text-sm text-muted-foreground max-md:hidden">
              Latest selections, auto-picks, and your watchlist hits.
            </p>
          </div>
          <div className="bg-primary px-3 py-2 text-right text-primary-foreground max-md:hidden">
            <div className="text-[0.6875rem] uppercase tracking-normal">Visible</div>
            <div className="text-lg font-semibold leading-none">{filteredPicks.length}</div>
          </div>
        </div>

        <div
          role="group"
          aria-label="Filter picks"
          className="mt-4 grid grid-cols-3 gap-2 max-md:mt-2 max-md:flex"
        >
          {filterOptions.map(({ key, label, count }) => {
            const selected = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setFilter(key);
                  setNewPickCount(0);
                }}
                className={cn(
                  chipStyles({ picked: selected }),
                  'flex-col items-start gap-0 px-3 py-2 text-left max-md:flex-1 max-md:flex-row max-md:items-center max-md:justify-center max-md:gap-1.5 max-md:px-1'
                )}
                aria-pressed={selected}
              >
                <div className="text-xs font-medium">{label}</div>
                <div className="mt-1 text-lg font-semibold leading-none max-md:mt-0 max-md:text-xs">
                  {count}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          id={contentId}
          ref={scrollRef}
          tabIndex={-1}
          className="min-h-0 flex-1 overflow-y-auto [overflow-anchor:none] max-md:overflow-visible max-md:[overflow-anchor:auto]"
          onScroll={(event) => {
            if (isNearTop(event.currentTarget)) setNewPickCount(0);
          }}
        >
          {filteredPicks.length === 0 ? (
            <div className="flex min-h-full flex-col items-center justify-center px-6 py-14 text-center text-muted-foreground">
              <div className="mx-auto mb-4 flex size-14 items-center justify-center bg-muted text-muted-foreground">
                <Sparkles aria-hidden="true" className="size-7" />
              </div>
              <p className="mb-1 text-lg font-semibold text-foreground">No picks yet</p>
              <p className="text-sm leading-6">
                {filter === 'all'
                  ? 'Draft selections will appear here as they happen'
                  : filter === 'my-picks'
                    ? 'Your picks will be shown here'
                    : 'Picks from your watchlist will appear here'}
              </p>
            </div>
          ) : (
            <ol aria-label="Picks, newest first" className="flex flex-col gap-3 p-3">
              {filteredPicks.map((pick) => (
                <li
                  key={pick.id}
                  data-pick-state={
                    isMyPick(pick) ? 'mine' : isWatchlistPick(pick) ? 'watchlist' : 'standard'
                  }
                  className={cn(
                    ' border p-4 transition-colors max-md:p-3',
                    getPickCardClasses(pick)
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex size-10 flex-shrink-0 items-center justify-center bg-primary text-sm font-semibold text-primary-foreground">
                        <span className="sr-only">Pick </span>
                        {pick.overall}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <h4 className="break-words text-sm font-semibold text-foreground">
                              {pick.player.name}
                            </h4>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              <SketchClub club={pick.player.club} />
                            </span>
                          </div>
                          <span className="bg-muted px-2 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                            {pick.player.position}
                          </span>
                          {pick.isKeeper && (
                            <span className="border border-product-ring bg-accent px-2 py-0.5 text-[0.6875rem] font-medium text-foreground">
                              Keeper
                            </span>
                          )}
                          {pick.auto && (
                            <span className="border border-border bg-card px-2 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                              Auto
                            </span>
                          )}
                          {isMyPick(pick) && (
                            <span className="inline-flex items-center gap-1 rounded-cut bg-primary px-2 py-0.5 text-[0.6875rem] font-medium text-primary-foreground">
                              <User className="size-3" aria-hidden="true" />
                              Mine
                            </span>
                          )}
                          {isWatchlistPick(pick) && !isMyPick(pick) && (
                            <span className="inline-flex items-center gap-1 rounded-cut border border-primary bg-accent px-2 py-0.5 text-[0.6875rem] font-medium text-secondary-foreground">
                              <Star className="size-3" aria-hidden="true" />
                              Watchlist
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          {(() => {
                            const { ownerName, tradedFromName } = getPickAttribution(pick);
                            return (
                              <span className="font-medium text-foreground">
                                {ownerName}
                                {tradedFromName ? (
                                  <span className="ml-1 font-normal text-muted-foreground">
                                    (via {tradedFromName})
                                  </span>
                                ) : null}
                              </span>
                            );
                          })()}
                          <span>Round {pick.round}</span>
                          <span className="max-md:hidden">Slot {pick.slot}</span>
                          <span className="max-md:hidden">{pick.player.club}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right max-md:shrink-0">
                      <div className="text-xs font-medium text-muted-foreground">
                        {formatTimeAgo(pick.madeAt)}
                      </div>
                      <div className="mt-1 text-[0.6875rem] text-muted-foreground max-md:hidden">
                        {formatLeagueTime(pick.madeAt, timeZone, 'time')}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
        {newPickCount > 0 ? (
          <button
            type="button"
            onClick={showNewestPicks}
            className={buttonStyles({
              variant: 'primary',
              size: 'sm',
              className: 'absolute left-1/2 top-3 z-10 -translate-x-1/2 shadow-hard',
            })}
          >
            {newPickCount === 1 ? 'Show 1 new pick' : `Show ${newPickCount} new picks`}
          </button>
        ) : null}
      </div>

      {filteredPicks.length > 0 && (
        <div className="shrink-0 border-t border-border bg-muted px-4 py-3 text-center text-xs text-muted-foreground">
          Showing {filteredPicks.length} of {picks.length} total picks
        </div>
      )}
    </aside>
  );
}
