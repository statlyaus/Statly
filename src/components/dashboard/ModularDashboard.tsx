'use client';

import type React from 'react';
import { useCallback, useEffect, useState } from 'react';

import Link from 'next/link';

import type { AuthUser } from '@/contexts/AuthContext';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, tableStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { fetchJson } from '@/lib/api';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';
import type { ManagerHome, ManagerHomeLeague } from '@/server/dashboard/managerHome';

import {
  focusRing,
  NeedsYouStrip,
  RailSection,
  SecondaryLink,
} from '@/components/dashboard/DashboardCards';
import { LeagueCard } from '@/components/dashboard/LeagueCard';
import { LeagueActivityRail } from '@/components/dashboard/LeagueActivityRail';
import { buildNeedsYou, sortLeagues } from '@/components/dashboard/dashboardModel';
import { LeagueCardsSkeleton } from '@/components/dashboard/DashboardLoading';
import { TeamJumper } from '@/components/dashboard/TeamJumper';

interface ModularDashboardProps {
  user?: AuthUser | null;
  userId?: string;
  initialHome?: ManagerHome | null;
}

type LoadState =
  { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; home: ManagerHome };

async function loadHome(userId: string, signal: AbortSignal): Promise<ManagerHome> {
  const response = await fetchJson<{ success: boolean; data: ManagerHome }>('/api/dashboard/home', {
    fetcher: authenticatedFetch,
    userId,
    signal,
  });
  return response.data;
}

function LadderRail({ league }: { league: ManagerHomeLeague }) {
  if (!league.ladder || league.ladder.length === 0) return null;
  const rows = league.ladder;
  return (
    <RailSection id={`ladder-${league.leagueId}`} title="Ladder">
      <table className={cn(tableStyles.table, 'table-fixed')}>
        <caption className="sr-only">{league.leagueName} ladder</caption>
        <colgroup>
          <col className="w-11" />
          <col />
          <col className="w-16" />
          <col className="w-16" />
        </colgroup>
        <thead>
          <tr className={tableStyles.headRow}>
            <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-3 py-2')}>
              <abbr title="Ladder position" className="no-underline">
                Pos
              </abbr>
            </th>
            <th scope="col" className={cn(tableStyles.th, 'px-2 py-2')}>
              Team
            </th>
            <th
              scope="col"
              className={cn(
                tableStyles.th,
                tableStyles.number,
                'bg-muted px-2 py-2 text-foreground'
              )}
            >
              <abbr title="Wins, losses, draws" className="no-underline">
                W–L
              </abbr>
            </th>
            <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-3 py-2')}>
              <abbr title="Category record, won–lost" className="no-underline">
                Cats
              </abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const gap = index > 0 && row.position - rows[index - 1].position > 1;
            return (
              <tr
                key={row.position}
                className={cn(
                  tableStyles.row,
                  'h-11',
                  row.isYou ? 'ground-sun font-semibold' : 'text-foreground',
                  gap && 'border-t-2 border-t-border'
                )}
              >
                <td className={cn(tableStyles.td, tableStyles.number, 'px-3 py-0')}>
                  {row.position}
                </td>
                <td className={cn(tableStyles.td, 'px-2 py-0')}>
                  <span className="flex items-center gap-2">
                    <TeamJumper team={row} size="sm" />
                    <span className="min-w-0 break-words py-1 leading-snug">
                      {row.teamName}
                      {row.isYou ? <span className="sr-only"> (your team)</span> : null}
                    </span>
                  </span>
                </td>
                <td
                  className={cn(
                    tableStyles.td,
                    tableStyles.number,
                    'px-2 py-0 font-bold',
                    !row.isYou && 'bg-muted/70'
                  )}
                >
                  {row.wins}–{row.losses}
                  {row.draws > 0 ? `–${row.draws}` : ''}
                </td>
                <td
                  className={cn(
                    tableStyles.td,
                    tableStyles.number,
                    'whitespace-nowrap py-0 pl-0 pr-3 text-muted-foreground'
                  )}
                >
                  {row.categoryWins}–{row.categoryLosses}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Link
        href={`/leagues/${encodeURIComponent(league.leagueId)}?tab=standings`}
        className={`flex min-h-11 items-center justify-center border-t border-border text-sm font-semibold text-foreground hover:bg-muted ${focusRing}`}
      >
        Full ladder
      </Link>
    </RailSection>
  );
}

export default function ModularDashboard({
  user,
  userId,
  initialHome = null,
}: ModularDashboardProps): React.ReactElement {
  const effectiveUserId = user?.uid ?? userId ?? '';
  const [state, setState] = useState<LoadState>(() =>
    initialHome ? { kind: 'ready', home: initialHome } : { kind: 'loading' }
  );
  const [attempt, setAttempt] = useState(0);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    if (initialHome && attempt === 0) {
      return;
    }
    if (!effectiveUserId) {
      return;
    }

    const controller = new AbortController();
    setState({ kind: 'loading' });

    loadHome(effectiveUserId, controller.signal)
      .then((home) => {
        setClockOffsetMs(0);
        setState({ kind: 'ready', home });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        logger.error('Failed to load manager home', error);
        setState({ kind: 'error', message: 'Leagues could not be loaded. Try again in a moment.' });
      });

    return () => controller.abort();
  }, [attempt, effectiveUserId, initialHome]);

  const leagues = state.kind === 'ready' ? sortLeagues(state.home.leagues) : [];
  const hasUpcomingDraft = leagues.some(
    (league) => league.status.kind === 'draft_scheduled' && Boolean(league.status.startsAt)
  );
  const hasLiveEvent = leagues.some(
    (league) => league.status.kind === 'round_live' || league.status.kind === 'draft_live'
  );

  // Gently advance the displayed clock once a minute after mount so draft countdowns stay fresh
  // without causing hydration mismatches or flashing digits.
  useEffect(() => {
    if (!hasUpcomingDraft || state.kind !== 'ready') return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setClockOffsetMs(Date.now() - startedAt);
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [hasUpcomingDraft, state.kind]);

  // Quietly refresh live rounds and live drafts every minute while the tab is visible.
  useEffect(() => {
    if (!hasLiveEvent || !effectiveUserId || state.kind !== 'ready') return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      loadHome(effectiveUserId, controller.signal)
        .then((home) => {
          setClockOffsetMs(0);
          setState({ kind: 'ready', home });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            logger.error('Background refresh of manager home failed', error);
          }
        });
    }, 60_000);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [effectiveUserId, hasLiveEvent, state.kind]);

  const generatedAt =
    state.kind === 'ready'
      ? new Date(new Date(state.home.generatedAt).getTime() + clockOffsetMs)
      : new Date(0);
  const needsYou = state.kind === 'ready' ? buildNeedsYou(leagues, generatedAt) : [];
  // One league's ladder beside several leagues' cards would be a league the page picked for you.
  const onlyLeague = leagues.length === 1 ? leagues[0] : null;

  return (
    <div className="min-h-screen bg-muted">
      <div className="mx-auto flex max-w-[var(--app-shell-max-width)] flex-col gap-5 px-4 pb-12 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="heading-page text-foreground">Your leagues</h1>
          {state.kind !== 'ready' || leagues.length > 0 ? (
            <div className="flex gap-2">
              <SecondaryLink href="/leagues/join">Join league</SecondaryLink>
              <SecondaryLink href="/leagues/new">Create league</SecondaryLink>
            </div>
          ) : null}
        </header>

        {state.kind === 'loading' ? (
          <div role="status" aria-busy="true" className="space-y-4">
            <p className="text-sm text-muted-foreground">Loading your leagues…</p>
            <LeagueCardsSkeleton />
          </div>
        ) : null}

        {state.kind === 'error' ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 border border-border bg-card px-4 py-4"
          >
            <p className="text-sm text-foreground">{state.message}</p>
            <button type="button" onClick={retry} className={buttonStyles()}>
              Try again
            </button>
          </div>
        ) : null}

        {state.kind === 'ready' && leagues.length === 0 ? (
          <section aria-labelledby="no-leagues-heading" className="border border-border bg-card">
            <EmptyState
              title="You are not in a league yet"
              headingLevel={2}
              titleId="no-leagues-heading"
              message="Join a league with an invite code, or create one and invite your friends."
              action={
                <div className="mt-2 flex flex-col items-center gap-3">
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <Link href="/leagues/join" className={buttonStyles({ variant: 'primary' })}>
                      Join league
                    </Link>
                    <Link href="/leagues/new" className={buttonStyles()}>
                      Create league
                    </Link>
                  </div>
                  <Link href="/help" className={textLinkStyles}>
                    How Statly works
                  </Link>
                </div>
              }
            />
          </section>
        ) : null}

        {state.kind === 'ready' && leagues.length > 0 ? (
          <>
            <NeedsYouStrip items={needsYou} />
            <section
              id="leagues"
              aria-labelledby="leagues-heading"
              // One league shares the row with its ladder and activity, which are taller than it.
              className={cn(
                'grid scroll-mt-24 gap-5 md:grid-cols-2 xl:grid-cols-3',
                onlyLeague && 'items-start'
              )}
            >
              <h2 id="leagues-heading" className="sr-only">
                My teams
              </h2>
              {leagues.map((league) => (
                <LeagueCard key={league.leagueId} league={league} now={generatedAt} />
              ))}
              {onlyLeague ? <LadderRail league={onlyLeague} /> : null}
              {onlyLeague && (onlyLeague.recentActivity?.length ?? 0) > 0 ? (
                <LeagueActivityRail league={onlyLeague} />
              ) : null}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
