'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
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
import { cn } from '@/lib/utils';
import { buildPreferenceCookie, LAST_LEAGUE_ID_COOKIE } from '@/lib/uiPreferences';
import type {
  DraftHistoryDetail,
  DraftHistoryParticipant,
  DraftHistoryPick,
} from '@/server/draft/readModels/draftHistoryReadModel';
import { EmptyState } from '@/components/ui/EmptyState';
import { SearchField } from '@/components/ui/SearchField';
import { alertStyles, buttonStyles, chipStyles, tableStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';

type DetailTab = 'rounds' | 'rosters' | 'timeline';

const DETAIL_TABS = [
  { id: 'rounds' as const, label: 'Rounds', icon: TableProperties },
  { id: 'rosters' as const, label: 'Rosters', icon: Users },
  { id: 'timeline' as const, label: 'Timeline', icon: Clock3 },
];

function formatDate(dateString: string | null) {
  if (!dateString) return 'Not recorded';

  return new Date(dateString).toLocaleDateString('en-AU', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Failed to load draft history';
}

export default function DraftHistoryDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const [draft, setDraft] = useState<DraftHistoryDetail | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('rounds');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [query, setQuery] = useState('');

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % DETAIL_TABS.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + DETAIL_TABS.length) % DETAIL_TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = DETAIL_TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = DETAIL_TABS[nextIndex];
    if (!nextTab) return;
    setActiveTab(nextTab.id);
    tabRefs.current[nextIndex]?.focus();
  };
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
                    Completed {formatDate(draft.completedAt)}
                  </span>
                  <span>{draft.teamCount} teams</span>
                  <span>{draft.totalRounds} rounds</span>
                  <span>{draft.selectedCategories.length} categories</span>
                  <span>League ID {draft.leagueId}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Metric label="Picks" value={`${draft.picksMade}/${draft.totalPicks}`} />
                <Metric label="Manual" value={draft.manualPickCount} />
                <Metric label="Auto" value={draft.autoPickCount} />
                <Metric label="Complete" value={`${draft.completionPct}%`} />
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
            <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
              <PickFeature label="First pick" pick={draft.firstPick} />
              <PickFeature label="Final pick" pick={draft.lastPick} />
            </section>

            <section className="border border-border bg-card p-4">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div
                  className="grid grid-cols-3 gap-1 rounded-md border border-border bg-background p-1"
                  role="tablist"
                  aria-label="Draft history views"
                >
                  {DETAIL_TABS.map((tab, index) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        ref={(el) => {
                          tabRefs.current[index] = el;
                        }}
                        id={`draft-history-tab-${tab.id}`}
                        type="button"
                        role="tab"
                        tabIndex={activeTab === tab.id ? 0 : -1}
                        aria-selected={activeTab === tab.id}
                        aria-controls="draft-history-tabpanel"
                        onClick={() => setActiveTab(tab.id)}
                        onKeyDown={(event) => handleTabKeyDown(event, index)}
                        className={chipStyles({
                          picked: activeTab === tab.id,
                          className: 'justify-center',
                        })}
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
                  enterKeyHint="search"
                  wrapperClassName="xl:w-[420px]"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search players, teams, positions, clubs, rounds"
                />
              </div>
            </section>

            <div
              id="draft-history-tabpanel"
              role="tabpanel"
              aria-labelledby={`draft-history-tab-${activeTab}`}
            >
              {activeTab === 'rounds' && (
                <RoundsView draft={draft} query={query} onClearSearch={() => setQuery('')} />
              )}
              {activeTab === 'rosters' && (
                <RostersView
                  participants={draft.participants}
                  query={query}
                  onClearSearch={() => setQuery('')}
                />
              )}
              {activeTab === 'timeline' && (
                <TimelineView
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

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="border border-border bg-background px-4 py-3">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

function PickFeature({ label, pick }: { label: string; pick: DraftHistoryPick | null }) {
  if (!pick) {
    return (
      <section className="border border-border bg-card p-5">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          {label}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">No pick recorded</p>
      </section>
    );
  }

  return (
    <section className="border border-border bg-card p-5">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-4 flex items-center gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-primary text-lg font-semibold text-primary-foreground">
          {pick.overall}
        </div>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{pick.player.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {pick.player.position} / {pick.player.club} / {pick.member.teamName}
          </p>
        </div>
      </div>
    </section>
  );
}

function RoundsView({
  draft,
  query,
  onClearSearch,
}: {
  draft: DraftHistoryDetail;
  query: string;
  onClearSearch: () => void;
}) {
  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const matchingRounds = draft.rounds
    .map((round) => {
      const picks = normalizedQuery
        ? round.picks.filter((pick) =>
            [
              pick.player.name,
              pick.player.position,
              pick.player.club,
              pick.member.teamName,
              pick.member.displayName,
              String(pick.overall),
              String(round.round),
            ]
              .join(' ')
              .toLowerCase()
              .includes(normalizedQuery)
          )
        : round.picks;

      return { round, picks };
    })
    .filter((entry) => entry.picks.length > 0);

  if (matchingRounds.length === 0) {
    return (
      <section className="border border-border bg-card">
        <EmptyState
          message={
            trimmedQuery
              ? `No picks match "${trimmedQuery}".`
              : 'No picks were recorded for this draft.'
          }
          action={
            trimmedQuery ? (
              <button
                type="button"
                onClick={onClearSearch}
                className={buttonStyles({ size: 'sm' })}
              >
                Clear search
              </button>
            ) : undefined
          }
        />
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {matchingRounds.map(({ round, picks }) => (
        <article key={round.round} className="border border-border bg-card">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-lg font-semibold">Round {round.round}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {picks.length} of {round.picks.length} selections shown
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className={cn(tableStyles.table, 'min-w-[920px]')}>
              <thead>
                <tr className={tableStyles.headRow}>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-5')}>
                    Pick
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Player
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Team
                  </th>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-5')}>
                    Slot
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Mode
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Time
                  </th>
                </tr>
              </thead>
              <tbody>
                {picks.map((pick) => (
                  <PickRow key={pick.id} pick={pick} />
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ))}
    </section>
  );
}

function RostersView({
  participants,
  query,
  onClearSearch,
}: {
  participants: DraftHistoryParticipant[];
  query: string;
  onClearSearch: () => void;
}) {
  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const matchingParticipants = participants
    .map((participant) => {
      const picks = normalizedQuery
        ? participant.picks.filter((pick) =>
            [
              pick.player.name,
              pick.player.position,
              pick.player.club,
              participant.teamName,
              participant.displayName,
              String(pick.overall),
              String(pick.round),
            ]
              .join(' ')
              .toLowerCase()
              .includes(normalizedQuery)
          )
        : participant.picks;

      return { participant, picks };
    })
    .filter((entry) => (normalizedQuery ? entry.picks.length > 0 : true));

  if (matchingParticipants.length === 0) {
    return (
      <section className="border border-border bg-card">
        <EmptyState
          message={
            trimmedQuery
              ? `No rosters match "${trimmedQuery}".`
              : 'No rosters were recorded for this draft.'
          }
          action={
            trimmedQuery ? (
              <button
                type="button"
                onClick={onClearSearch}
                className={buttonStyles({ size: 'sm' })}
              >
                Clear search
              </button>
            ) : undefined
          }
        />
      </section>
    );
  }

  return (
    <section className="grid gap-4 xl:grid-cols-2">
      {matchingParticipants.map(({ participant, picks }) => (
        <article key={participant.id} className="border border-border bg-card">
          <div className="flex items-start justify-between gap-4 border-b border-border p-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold text-muted-foreground">
                {getInitials(participant.teamName)}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold">{participant.teamName}</h2>
                <p className="truncate text-sm text-muted-foreground">
                  {participant.displayName} / Slot {participant.slot ?? '-'}
                </p>
              </div>
            </div>
            <span className="rounded-md bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
              {normalizedQuery
                ? `${picks.length} of ${participant.pickCount} picks`
                : `${participant.pickCount} picks`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className={cn(tableStyles.table, 'min-w-[640px]')}>
              <thead>
                <tr className={tableStyles.headRow}>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-5')}>
                    Pick
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Player
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Position
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Club
                  </th>
                </tr>
              </thead>
              <tbody>
                {picks.map((pick) => (
                  <tr key={pick.id} className={tableStyles.row}>
                    <td className={cn(tableStyles.td, tableStyles.number, 'px-5 font-semibold')}>
                      #{pick.overall}
                    </td>
                    <td className={cn(tableStyles.td, 'px-5')}>{pick.player.name}</td>
                    <td className={cn(tableStyles.td, 'px-5 text-muted-foreground')}>
                      {pick.player.position}
                    </td>
                    <td className={cn(tableStyles.td, 'px-5 text-muted-foreground')}>
                      {pick.player.club}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ))}
    </section>
  );
}

function TimelineView({
  picks,
  query,
  onClearSearch,
}: {
  picks: DraftHistoryPick[];
  query: string;
  onClearSearch: () => void;
}) {
  const trimmedQuery = query.trim();

  return (
    <section className="border border-border bg-card">
      <div className="border-b border-border px-5 py-4">
        <h2 className="text-lg font-semibold">Pick timeline</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Showing {picks.length} selections newest first
        </p>
      </div>
      {picks.length === 0 ? (
        <EmptyState
          message={
            trimmedQuery
              ? `No picks match "${trimmedQuery}".`
              : 'No picks were recorded for this draft.'
          }
          action={
            trimmedQuery ? (
              <button
                type="button"
                onClick={onClearSearch}
                className={buttonStyles({ size: 'sm' })}
              >
                Clear search
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="divide-y divide-border">
          {picks.map((pick) => (
            <div key={pick.id} className="grid gap-3 p-5 md:grid-cols-[96px_minmax(0,1fr)_220px]">
              <div className="text-sm font-semibold">#{pick.overall}</div>
              <div className="min-w-0">
                <p className="truncate font-semibold">{pick.player.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Round {pick.round} / {pick.player.position} / {pick.player.club}
                </p>
              </div>
              <div className="text-sm text-muted-foreground md:text-right">
                <p className="font-medium text-foreground">{pick.member.teamName}</p>
                <p>{formatDate(pick.madeAt)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function PickRow({ pick }: { pick: DraftHistoryPick }) {
  return (
    <tr className={tableStyles.row}>
      <td className={cn(tableStyles.td, tableStyles.number, 'px-5 font-semibold')}>
        #{pick.overall}
      </td>
      <td className={cn(tableStyles.td, 'px-5')}>
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold text-muted-foreground">
            {getInitials(pick.player.club)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold">{pick.player.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {pick.player.position} / {pick.player.club}
            </p>
          </div>
        </div>
      </td>
      <td className={cn(tableStyles.td, 'px-5')}>{pick.member.teamName}</td>
      <td className={cn(tableStyles.td, tableStyles.number, 'px-5 text-muted-foreground')}>
        {pick.slot}
      </td>
      <td className={cn(tableStyles.td, 'px-5')}>
        <span className="rounded-md border border-border px-2 py-1 text-xs font-semibold text-muted-foreground">
          {pick.auto ? 'Auto' : 'Manual'}
        </span>
      </td>
      <td className={cn(tableStyles.td, 'px-5 text-muted-foreground')}>
        {formatDate(pick.madeAt)}
      </td>
    </tr>
  );
}
