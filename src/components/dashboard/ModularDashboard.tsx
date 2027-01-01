'use client';

import type React from 'react';
import { useCallback, useEffect, useState } from 'react';

import Link from 'next/link';

import type { AuthUser } from '@/contexts/AuthContext';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { fetchJson } from '@/lib/api';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';
import type { ManagerHome } from '@/server/dashboard/managerHome';

import { LadderCard } from '@/components/dashboard/LadderCard';
import { LeagueActivityRail } from '@/components/dashboard/LeagueActivityRail';
import { LeagueList } from '@/components/dashboard/LeagueList';
import { LeaguesBand, pageEdge } from '@/components/dashboard/LeaguesBand';
import { sortLeagues } from '@/components/dashboard/dashboardModel';
import { LeagueListSkeleton } from '@/components/dashboard/DashboardLoading';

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
  const hasCountdown = leagues.some(
    ({ status }) =>
      (status.kind === 'draft_scheduled' || status.kind === 'round_upcoming') &&
      Boolean(status.startsAt)
  );
  const hasLiveEvent = leagues.some(
    (league) => league.status.kind === 'round_live' || league.status.kind === 'draft_live'
  );

  // Gently advance the displayed clock once a minute after mount so countdowns stay fresh
  // without causing hydration mismatches or flashing digits.
  useEffect(() => {
    if (!hasCountdown || state.kind !== 'ready') return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setClockOffsetMs(Date.now() - startedAt);
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [hasCountdown, state.kind]);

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
  // One league's ladder under several leagues would be a league the page picked for you.
  const onlyLeague = leagues.length === 1 ? leagues[0] : null;

  return (
    <div className="min-h-screen bg-muted">
      <LeaguesBand>
        <Link href="/leagues/new" className={buttonStyles({ variant: 'primary' })}>
          Create league
        </Link>
        <Link href="/leagues/join" className={buttonStyles()}>
          Join league
        </Link>
      </LeaguesBand>
      <div className={`${pageEdge} flex flex-col gap-6 pb-12 max-sm:px-0 sm:pt-6`}>
        {state.kind === 'loading' ? (
          <div role="status" aria-busy="true">
            <span className="sr-only">Loading your leagues</span>
            <LeagueListSkeleton />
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
          <section
            aria-labelledby="no-leagues-heading"
            className="border border-border bg-card max-sm:border-x-0"
          >
            <EmptyState
              className="[&_p]:text-foreground"
              title="You are not in a league yet"
              headingLevel={2}
              titleId="no-leagues-heading"
              message="Join a league with an invite code, or create one and invite your friends."
              action={
                <Link href="/help" className={cn(textLinkStyles, 'mt-2')}>
                  How Statly works
                </Link>
              }
            />
          </section>
        ) : null}

        {state.kind === 'ready' && leagues.length > 0 ? (
          <>
            <section id="leagues" aria-labelledby="leagues-heading" className="scroll-mt-24">
              <h2 id="leagues-heading" className="sr-only">
                My teams
              </h2>
              <LeagueList leagues={leagues} now={generatedAt} />
            </section>
            {onlyLeague ? (
              <div className="grid items-start gap-6 max-sm:px-4 md:auto-cols-fr md:grid-flow-col">
                <LadderCard league={onlyLeague} />
                {(onlyLeague.recentActivity?.length ?? 0) > 0 ? (
                  <LeagueActivityRail league={onlyLeague} />
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
