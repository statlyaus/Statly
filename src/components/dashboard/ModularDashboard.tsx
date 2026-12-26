'use client';

import type React from 'react';
import { useCallback, useEffect, useState } from 'react';

import Link from 'next/link';

import type { AuthUser } from '@/contexts/AuthContext';
import { TeamMark } from '@/components/scores/MatchupScore';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, tableStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { fetchJson } from '@/lib/api';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';
import type { ManagerHome, ManagerHomeLeague } from '@/server/dashboard/managerHome';

import {
  focusRing,
  NeedsYouRail,
  RailSection,
  SecondaryLink,
  TeamCard,
} from '@/components/dashboard/DashboardCards';
import { LeagueActivityRail } from '@/components/dashboard/LeagueActivityRail';
import {
  buildNeedsYou,
  leagueStatusLabel,
  matchupResultLine,
  sortLeagues,
  type NeedsYouItem,
} from '@/components/dashboard/dashboardModel';

export { buildNeedsYou, leagueStatusLabel, matchupResultLine, sortLeagues };
export type { NeedsYouItem };

interface ModularDashboardProps {
  user?: AuthUser | null;
  userId?: string;
  initialHome?: ManagerHome | null;
}

type LoadState =
  { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; home: ManagerHome };

function LadderRail({ league }: { league: ManagerHomeLeague }) {
  if (!league.ladder || league.ladder.length === 0) return null;
  const rows = league.ladder;
  return (
    <RailSection id={`ladder-${league.leagueId}`} title="Ladder">
      <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
        {league.leagueName}
      </p>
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
                    <TeamMark
                      teamName={row.teamName}
                      logoUrl={row.logoUrl}
                      logoFraming={row.logoFraming}
                      size="sm"
                    />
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
                    'px-3 py-0 text-muted-foreground max-md:whitespace-nowrap max-md:pl-0'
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

    fetchJson<{ success: boolean; data: ManagerHome }>('/api/dashboard/home', {
      fetcher: authenticatedFetch,
      userId: effectiveUserId,
      signal: controller.signal,
    })
      .then((response) => {
        setClockOffsetMs(0);
        setState({ kind: 'ready', home: response.data });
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
      fetchJson<{ success: boolean; data: ManagerHome }>('/api/dashboard/home', {
        fetcher: authenticatedFetch,
        userId: effectiveUserId,
        signal: controller.signal,
      })
        .then((response) => {
          setClockOffsetMs(0);
          setState({ kind: 'ready', home: response.data });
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
  const ladderLeague = leagues.find((league) => league.ladder && league.ladder.length > 0) ?? null;
  const activityLeague =
    leagues.find((league) => (league.recentActivity?.length ?? 0) > 0) ?? leagues[0] ?? null;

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
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="grid gap-5 xl:grid-cols-2">
                <div className="h-56 animate-pulse motion-reduce:animate-none border border-border bg-card p-6">
                  <div className="h-5 w-2/5 bg-muted" />
                  <div className="mt-4 h-4 w-3/5 bg-muted" />
                  <div className="mt-6 h-20 w-full bg-muted" />
                </div>
                <div className="h-56 animate-pulse motion-reduce:animate-none border border-border bg-card p-6">
                  <div className="h-5 w-2/5 bg-muted" />
                  <div className="mt-4 h-4 w-3/5 bg-muted" />
                  <div className="mt-6 h-20 w-full bg-muted" />
                </div>
              </div>
              <div className="h-56 animate-pulse motion-reduce:animate-none border border-border bg-card p-6">
                <div className="h-5 w-1/2 bg-muted" />
                <div className="mt-4 space-y-3">
                  <div className="h-10 w-full bg-muted" />
                  <div className="h-10 w-full bg-muted" />
                </div>
              </div>
            </div>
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
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
            {/* First on a phone, where the rail falls below every league card. Hidden with display,
                so only one of the two lists is ever read out. */}
            {needsYou.length > 0 ? (
              <div className="md:hidden">
                <NeedsYouRail items={needsYou} id="needs-you-first" />
              </div>
            ) : null}
            <section
              id="leagues"
              aria-labelledby="leagues-heading"
              className="scroll-mt-24 lg:col-start-1 lg:row-start-1"
            >
              <h2 id="leagues-heading" className="sr-only">
                My teams
              </h2>
              <div className={leagues.length === 1 ? 'grid gap-5' : 'grid gap-5 xl:grid-cols-2'}>
                {leagues.map((league) => (
                  <TeamCard key={league.leagueId} league={league} now={generatedAt} />
                ))}
              </div>
            </section>
            <div className="flex flex-col gap-5 lg:col-start-2 lg:row-start-1">
              <div className={needsYou.length > 0 ? 'max-md:hidden' : undefined}>
                <NeedsYouRail items={needsYou} />
              </div>
              {ladderLeague ? <LadderRail league={ladderLeague} /> : null}
              {activityLeague ? (
                <LeagueActivityRail key={activityLeague.leagueId} league={activityLeague} />
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
