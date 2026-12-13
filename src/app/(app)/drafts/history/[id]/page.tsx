'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Clock3,
  TableProperties,
  Trophy,
  Users,
} from 'lucide-react';

import { useAuth } from '@/contexts/AuthContext';
import { fetchApi } from '@/lib/api';
import { withSafeNext } from '@/lib/safeRedirect';
import { buildPreferenceCookie, LAST_LEAGUE_ID_COOKIE } from '@/lib/uiPreferences';
import type { DraftHistoryDetail } from '@/server/draft/readModels/draftHistoryReadModel';
import { SearchField } from '@/components/ui/SearchField';
import { alertStyles, buttonStyles, chipStyles, focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/Spinner';

import {
  DraftHistoryMetric,
  DraftHistoryPickFeature,
  DraftHistoryRostersView,
  DraftHistoryRoundsView,
  DraftHistoryTimelineView,
  formatDraftHistoryDate,
} from './DraftHistoryDetailViews';

type DetailTab = 'rounds' | 'rosters' | 'timeline';

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Failed to load draft history';
}

export default function DraftHistoryDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const [draft, setDraft] = useState<DraftHistoryDetail | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('rounds');
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const queryLeagueId = searchParams?.get('leagueId') ?? '';
  const searchString = searchParams?.toString() ?? '';
  const currentPathWithQuery = params?.id
    ? `/drafts/history/${encodeURIComponent(params.id)}${searchString ? `?${searchString}` : ''}`
    : '/drafts/history';
  const activeLeagueId = draft?.leagueId ?? queryLeagueId;
  const backToHistoryHref = activeLeagueId
    ? `/drafts/history?leagueId=${encodeURIComponent(activeLeagueId)}`
    : '/drafts/history';

  useEffect(() => {
    const fetchDraftHistoryDetail = async () => {
      if (!user || !params?.id) {
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setError(null);
        const response = await fetchApi(`drafts/history/${params.id}`);

        if (response.success) {
          setDraft(response.data);
        } else {
          setError('Failed to load draft history detail');
        }
      } catch (err) {
        console.error('Error fetching draft history detail:', err);
        setError(getErrorMessage(err));
      } finally {
        setIsLoading(false);
      }
    };

    fetchDraftHistoryDetail();
  }, [params?.id, user]);

  useEffect(() => {
    if (!draft?.leagueId || typeof document === 'undefined') return;
    document.cookie = buildPreferenceCookie(LAST_LEAGUE_ID_COOKIE, draft.leagueId);
  }, [draft?.leagueId]);

  const filteredTimeline = useMemo(() => {
    const timeline = draft?.timeline ?? [];
    const normalizedQuery = query.trim().toLowerCase();

    if (!normalizedQuery) return timeline;

    return timeline.filter((pick) =>
      [
        pick.player.name,
        pick.player.position,
        pick.player.club,
        pick.member.teamName,
        pick.member.displayName,
        String(pick.overall),
        String(pick.round),
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }, [draft?.timeline, query]);

  if (authLoading && !user) {
    return (
      <div className="min-h-screen bg-background px-4 py-10 text-foreground">
        <section
          role="status"
          aria-live="polite"
          className="mx-auto max-w-md border border-border bg-card p-8 text-center"
        >
          <Spinner />
          <p className="mt-4 text-sm font-semibold">Loading completed draft</p>
        </section>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-background px-4 py-10 text-foreground">
        <section className="mx-auto max-w-md border border-border bg-card p-6 text-center">
          <Trophy className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">Sign in required</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Sign in to open archived draft boards.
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

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-[1760px] flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8">
        <section className="border border-border bg-card p-5">
          <Link href={backToHistoryHref} className={buttonStyles()}>
            <ArrowLeft className="size-5" aria-hidden="true" />
            Draft history
          </Link>

          {draft && (
            <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(520px,0.48fr)] xl:items-end">
              <div>
                <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  Completed draft
                </p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                  {draft.name}
                </h1>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="h-4 w-4" aria-hidden="true" />
                    Completed {formatDraftHistoryDate(draft.completedAt)}
                  </span>
                  <span>{draft.teamCount} teams</span>
                  <span>{draft.totalRounds} rounds</span>
                  <span>{draft.selectedCategories.length} categories</span>
                  <span>League ID {draft.leagueId}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <DraftHistoryMetric
                  label="Picks"
                  value={`${draft.picksMade}/${draft.totalPicks}`}
                />
                <DraftHistoryMetric label="Manual" value={draft.manualPickCount} />
                <DraftHistoryMetric label="Auto" value={draft.autoPickCount} />
                <DraftHistoryMetric label="Complete" value={`${draft.completionPct}%`} />
              </div>
            </div>
          )}
        </section>

        {isLoading && (
          <section
            role="status"
            aria-live="polite"
            className="border border-border bg-card p-8 text-center"
          >
            <Spinner />
            <p className="mt-4 text-sm font-semibold">Loading completed draft</p>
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

        {!isLoading && !error && draft && (
          <>
            {/* One row, two matching cards (Apple, Lockups: same size in a row). */}
            <section className="grid gap-4 lg:grid-cols-2">
              <DraftHistoryPickFeature label="First pick" pick={draft.firstPick} />
              <DraftHistoryPickFeature label="Final pick" pick={draft.lastPick} />
            </section>

            <section className="border border-border bg-card p-4">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div
                  className="grid grid-cols-3 gap-1 rounded-md border border-border bg-background p-1"
                  role="tablist"
                  aria-label="Draft history views"
                >
                  {(
                    [
                      { id: 'rounds', label: 'Rounds', icon: TableProperties },
                      { id: 'rosters', label: 'Rosters', icon: Users },
                      { id: 'timeline', label: 'Timeline', icon: Clock3 },
                    ] as const
                  ).map((tab, index, tabs) => {
                    const Icon = tab.icon;
                    const isSelected = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        id={`draft-history-tab-${tab.id}`}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        aria-controls={`draft-history-panel-${tab.id}`}
                        tabIndex={activeTab === tab.id ? 0 : -1}
                        onClick={() => setActiveTab(tab.id)}
                        onKeyDown={(event) => {
                          let nextIndex = -1;
                          if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
                          else if (event.key === 'ArrowLeft')
                            nextIndex = (index - 1 + tabs.length) % tabs.length;
                          else if (event.key === 'Home') nextIndex = 0;
                          else if (event.key === 'End') nextIndex = tabs.length - 1;
                          if (nextIndex === -1) return;
                          event.preventDefault();
                          const next = tabs[nextIndex];
                          if (!next) return;
                          setActiveTab(next.id);
                          document.getElementById(`draft-history-tab-${next.id}`)?.focus();
                        }}
                        className={cn(
                          chipStyles({ picked: isSelected }),
                          // Packed 4px apart, so the ring sits inside the tab, not over the next one.
                          focusInset,
                          'justify-center'
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
                <label htmlFor="draft-detail-search" className="sr-only">
                  Search picks
                </label>
                <SearchField
                  id="draft-detail-search"
                  size="sm"
                  wrapperClassName="xl:w-[420px]"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search players, teams, positions, clubs, rounds"
                />
              </div>
            </section>

            <div
              id={`draft-history-panel-${activeTab}`}
              role="tabpanel"
              aria-labelledby={`draft-history-tab-${activeTab}`}
            >
              {activeTab === 'rounds' && (
                <DraftHistoryRoundsView
                  draft={draft}
                  query={query}
                  onClearSearch={() => setQuery('')}
                />
              )}
              {activeTab === 'rosters' && (
                <DraftHistoryRostersView
                  participants={draft.participants}
                  query={query}
                  onClearSearch={() => setQuery('')}
                />
              )}
              {activeTab === 'timeline' && (
                <DraftHistoryTimelineView
                  picks={filteredTimeline}
                  query={query}
                  onClearSearch={() => setQuery('')}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
