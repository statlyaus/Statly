'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';

import { ClubBadge, ClubSquare } from '@/components/aflTradeStory/ClubBadge';
import { formatSigned } from '@/components/aflTradeStory/tradePageModel';
import { tradesListHref, type TradeYearSummary } from '@/components/aflTradeStory/tradesListQuery';
import { focusOutline } from '@/components/ui/controlStyles';

import type { TrophyRoomController } from './trophyRoomScene';

/**
 * The home page's "Season by season" Trade Trophy Room (owner, 2026-12-13): a Three.js curved
 * architectural rotunda with backlit alcoves for each season's biggest club net win and a sculpted
 * Statly ball trophy inside the central glass vitrine. Hovering spotlights an alcove; clicking any
 * alcove or season plaque goes straight to the trades list filtered to that club and year.
 */

const cellFocusOutline =
  'focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-dashed focus-visible:outline-ring';

function seasonHref(season: TradeYearSummary): string {
  const win = season.biggest ?? season.projectedBiggest;
  return tradesListHref({ year: season.year, club: win?.slug ?? null, sort: 'newest' });
}

export function SeasonTrophyRoom({ seasons }: { seasons: readonly TradeYearSummary[] }) {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<TrophyRoomController | null>(null);
  const defaultIndex = Math.max(0, Math.floor((seasons.length - 1) / 2));
  const [activeIndex, setActiveIndex] = useState(defaultIndex);
  const [webglFailed, setWebglFailed] = useState(false);

  const seasonsRef = useRef(seasons);
  seasonsRef.current = seasons;

  useEffect(() => {
    const container = stageRef.current;
    if (!container || seasons.length === 0) return;

    let cancelled = false;
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    void import('./trophyRoomScene')
      .then(({ createTrophyRoomScene }) => {
        if (cancelled) return;
        try {
          const controller = createTrophyRoomScene({
            container,
            seasons: seasonsRef.current,
            initialIndex: defaultIndex,
            reducedMotion,
            onFocusChange: (index) => setActiveIndex(index),
            onSelectSeason: (index) => {
              const target = seasonsRef.current[index];
              if (target) router.push(seasonHref(target));
            },
          });
          controllerRef.current = controller;
          setWebglFailed(false);
        } catch {
          // Non-WebGL environments keep the full interactive season plaque grid below.
          setWebglFailed(true);
        }
      })
      .catch(() => {
        setWebglFailed(true);
      });

    return () => {
      cancelled = true;
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, [defaultIndex, router, seasons]);

  const focusSeason = (index: number) => {
    setActiveIndex(index);
    controllerRef.current?.setFocusedIndex(index);
  };

  if (seasons.length === 0) return null;

  const active = seasons[activeIndex] ?? seasons[0]!;
  const activeWin = active.biggest ?? active.projectedBiggest;
  const activeProjected = active.biggest === null && active.projectedBiggest !== null;
  const activeMargin =
    activeWin !== null && active.runnerUp !== null ? activeWin.net - active.runnerUp.net : null;
  const anyProvisional = seasons.some(({ biggest }) => biggest?.provisional);

  return (
    <div className="mt-6">
      <div className="ground-ink border-2 border-foreground">
        {/* 3D WebGL Museum Rotunda Stage */}
        <div
          ref={stageRef}
          data-illustration=""
          className={`relative w-full overflow-hidden ${
            webglFailed ? 'hidden' : 'aspect-[4/3] sm:aspect-[16/9]'
          }`}
        />

        {/* Active season museum plaque strip */}
        {activeWin !== null ? (
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <ClubSquare clubName={activeWin.name} />
              <div className="min-w-0">
                <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-display text-lg font-extrabold leading-none tabular-nums">
                    {active.year} · {activeWin.name}
                  </span>
                  <b className="font-display text-lg font-extrabold leading-none tabular-nums text-primary">
                    {formatSigned(activeWin.net)}
                    {!activeProjected && activeWin.provisional ? (
                      <>
                        <span aria-hidden="true">*</span>
                        <span className="sr-only">, part not valued yet</span>
                      </>
                    ) : null}{' '}
                    PAV
                  </b>
                  {activeProjected ? (
                    <span className="font-hand text-xl leading-none text-muted-foreground">
                      projected
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {active.winnerTrades} {active.winnerTrades === 1 ? 'trade' : 'trades'} (
                  {activeWin.ahead}–{activeWin.behind})
                  {active.runnerUp && activeMargin !== null
                    ? ` · ${formatSigned(activeMargin)} ahead of ${active.runnerUp.name} (${formatSigned(active.runnerUp.net)})`
                    : ''}
                </p>
              </div>
            </div>
            <Link
              href={seasonHref(active)}
              prefetch={false}
              className={`inline-flex min-h-11 items-center gap-2 rounded-cut bg-primary px-4 py-2 font-display text-sm font-bold text-primary-foreground transition hover:opacity-90 ${focusOutline}`}
            >
              Inspect {active.year} trades
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : null}

        {/* Interactive season alcove index: keyboard, touch, screen-reader, and hover-synced links */}
        <ol className="grid grid-cols-2 border-t border-border sm:grid-cols-4 lg:grid-cols-8">
          {seasons.map((season, index) => {
            const win = season.biggest ?? season.projectedBiggest;
            const isProjected = season.biggest === null && season.projectedBiggest !== null;
            const isActive = index === activeIndex;
            const tradeCountLabel = `${season.winnerTrades} ${
              season.winnerTrades === 1 ? 'trade' : 'trades'
            }`;
            return (
              <li
                key={season.year}
                className="border-r border-b border-border last:border-r-0 lg:border-b-0"
              >
                <Link
                  href={seasonHref(season)}
                  prefetch={false}
                  aria-current={isActive ? 'true' : undefined}
                  onMouseEnter={() => focusSeason(index)}
                  onFocus={() => focusSeason(index)}
                  className={`flex h-full min-h-11 flex-col justify-between gap-2 px-3 py-3 transition ${cellFocusOutline} ${
                    isActive ? 'bg-foreground/10' : 'hover:bg-foreground/5'
                  }`}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span
                      className={`font-display text-xl font-extrabold leading-none tabular-nums ${
                        isActive ? 'text-primary' : 'text-foreground'
                      }`}
                    >
                      {season.year}
                    </span>
                    {isProjected ? (
                      <span className="font-hand text-base leading-none text-muted-foreground">
                        projected
                      </span>
                    ) : null}
                  </span>
                  {win === null ? (
                    <span className="text-xs text-muted-foreground">No result yet</span>
                  ) : (
                    <span className="flex flex-col gap-1">
                      <ClubBadge clubName={win.name} />
                      <b className="font-display text-base font-extrabold leading-none tabular-nums">
                        {formatSigned(win.net)}
                        {!isProjected && win.provisional ? (
                          <>
                            <span aria-hidden="true">*</span>
                            <span className="sr-only">, part not valued yet</span>
                          </>
                        ) : null}
                      </b>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {tradeCountLabel}
                      </span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>

      <p className="mt-4 text-sm text-muted-foreground">
        Each alcove shows the club with that season&rsquo;s biggest net win. Drag to turn the room,
        or click any alcove to filter its trades. Projected years have no season played since those
        trades.
        {anyProvisional ? ' * Part of these trades isn’t valued yet, so it’s left out.' : ''}
      </p>
    </div>
  );
}
