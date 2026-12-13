'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, Archive, ChevronLeft, Search } from 'lucide-react';

import { useAuth } from '@/contexts/AuthContext';
import { fetchApi } from '@/lib/api';
import { withSafeNext } from '@/lib/safeRedirect';
import {
  buildPreferenceCookie,
  LAST_LEAGUE_ID_COOKIE,
  parseLeaguePreference,
  readCookieValue,
} from '@/lib/uiPreferences';
import type { DraftHistoryListResult } from '@/server/draft/readModels/draftHistoryReadModel';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';

import { DraftHistoryCard, DraftHistorySummaryMetric } from './DraftHistoryCard';

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Failed to load draft history';
}

export default function DraftHistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const [history, setHistory] = useState<DraftHistoryListResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedLeagueId, setSelectedLeagueId] = useState('');

  const queryLeagueId = searchParams?.get('leagueId') ?? '';
  const searchString = searchParams?.toString() ?? '';
  const currentPathWithQuery = searchString ? `/drafts/history?${searchString}` : '/drafts/history';

  useEffect(() => {
    const fetchDraftHistory = async () => {
      if (!user) {
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setError(null);
        const persistedLeagueId =
          typeof document === 'undefined'
            ? undefined
            : readCookieValue(document.cookie, LAST_LEAGUE_ID_COOKIE);
        const scopedLeagueId = parseLeaguePreference(queryLeagueId || persistedLeagueId);
        setSelectedLeagueId(scopedLeagueId ?? '');

        if (scopedLeagueId && queryLeagueId) {
          document.cookie = buildPreferenceCookie(LAST_LEAGUE_ID_COOKIE, scopedLeagueId);
        }

        const endpoint = scopedLeagueId
          ? `drafts/history?limit=50&leagueId=${encodeURIComponent(scopedLeagueId)}`
          : 'drafts/history?limit=50';
        const response = await fetchApi(endpoint);

        if (response.success) {
          setHistory(response.data);
        } else {
          setError('Failed to load draft history');
        }
      } catch (err) {
        console.error('Error fetching draft history:', err);
        setError(getErrorMessage(err));
      } finally {
        setIsLoading(false);
      }
    };

    fetchDraftHistory();
  }, [queryLeagueId, user]);

  const filteredDrafts = useMemo(() => {
    const drafts = history?.drafts ?? [];
    const normalizedQuery = query.trim().toLowerCase();

    if (!normalizedQuery) return drafts;

    return drafts.filter((draft) => {
      const searchable = [
        draft.name,
        draft.status,
        draft.firstPick?.player.name,
        draft.lastPick?.player.name,
        ...draft.participants.flatMap((participant) => [
          participant.teamName,
          participant.displayName,
          ...participant.picks.slice(0, 6).map((pick) => pick.player.name),
        ]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return searchable.includes(normalizedQuery);
    });
  }, [history?.drafts, query]);

  if (authLoading && !user) {
    return (
      <div className="min-h-screen bg-background px-4 py-10 text-foreground">
        <section
          role="status"
          aria-live="polite"
          className="mx-auto max-w-md border border-border bg-card p-8 text-center"
        >
          <Spinner />
          <p className="mt-4 text-sm font-semibold">Loading draft history</p>
        </section>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-background px-4 py-10 text-foreground">
        <section className="mx-auto max-w-md border border-border bg-card p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <Archive className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">Sign in required</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Sign in to review completed draft rooms and archived roster outcomes.
          </p>
          <Link
            href={withSafeNext('/login', currentPathWithQuery)}
            className={buttonStyles({ variant: 'primary', className: 'mt-5 w-full' })}
          >
            Sign in
          </Link>
        </section>
      </div>
    );
  }

  const metrics = history?.metrics ?? {
    draftCount: 0,
    pickCount: 0,
    teamCount: 0,
    autoPickCount: 0,
    manualPickCount: 0,
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-[1760px] flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8">
        <section className="border border-border bg-card p-5">
          <Link href="/drafts" className={buttonStyles()}>
            <ChevronLeft className="size-5" aria-hidden="true" />
            Draft center
          </Link>
          <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(560px,0.55fr)] xl:items-end">
            <div>
              <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Archive
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                Draft history
              </h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground sm:text-base">
                Audit completed drafts, compare roster builds, and replay every selection by round,
                team, and player.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <DraftHistorySummaryMetric label="Drafts" value={metrics.draftCount} />
              <DraftHistorySummaryMetric label="Picks" value={metrics.pickCount} />
              <DraftHistorySummaryMetric label="Teams" value={metrics.teamCount} />
              <DraftHistorySummaryMetric label="Manual" value={metrics.manualPickCount} />
              <DraftHistorySummaryMetric label="Auto" value={metrics.autoPickCount} />
            </div>
          </div>
        </section>

        <section className="border border-border bg-card p-4">
          <label htmlFor="draft-history-search" className="sr-only">
            Search draft history
          </label>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative md:w-[520px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="draft-history-search"
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-11 w-full rounded-md border border-input bg-background pl-10 pr-3 text-sm outline-none transition focus:border-ring focus:ring-2 focus:ring-ring/20"
                placeholder="Search leagues, teams, managers, or players"
              />
            </div>
            <p className="text-sm font-medium text-muted-foreground">
              Showing {filteredDrafts.length} of {history?.drafts.length ?? 0} completed drafts
            </p>
          </div>
          {selectedLeagueId ? (
            <p className="mt-3 text-sm font-medium text-muted-foreground">
              League scope:{' '}
              <span className="text-foreground">
                {history?.drafts[0]?.name ?? selectedLeagueId}
              </span>
            </p>
          ) : null}
        </section>

        {isLoading && (
          <section
            role="status"
            aria-live="polite"
            className="border border-border bg-card p-8 text-center"
          >
            <Spinner />
            <p className="mt-4 text-sm font-semibold">Loading draft history</p>
          </section>
        )}

        {error && (
          <section role="alert" className={`p-5 ${alertStyles({ tone: 'error' })}`}>
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              <p className="text-sm font-semibold">{error}</p>
            </div>
          </section>
        )}

        {!isLoading && !error && filteredDrafts.length === 0 && (
          <section className="border border-dashed border-border bg-card p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-muted text-muted-foreground">
              <Archive className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold">
              {history?.drafts.length ? 'No matching drafts' : 'No completed drafts yet'}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              Completed rooms will appear here with full rosters, pick counts, and round-by-round
              selection history.
            </p>
          </section>
        )}

        {!isLoading && !error && filteredDrafts.length > 0 && (
          <section className="grid gap-4">
            {filteredDrafts.map((draft) => (
              <DraftHistoryCard key={draft.id} draft={draft} />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
