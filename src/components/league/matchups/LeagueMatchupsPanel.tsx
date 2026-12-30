'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ClubResultStrip } from '@/components/league/noLosers/ClubResultStrip';
import { CategoryPreviewScore } from '@/components/scores/CategoryPreviewScore';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import {
  BloodsuckerMatchupWarning,
  shouldWarnOfBloodsucker,
} from '@/components/league/bloodsucker/BloodsuckerMatchupWarning';
import {
  lineupHref,
  readRoundChoice,
  writeRoundChoice,
  type RoundChoice,
} from '@/components/league/roundChoice';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { formatLeagueTime } from '@/lib/leagueTime';
import { statsReadLine } from '@/lib/leagues/matchupPlayers';
import { cn } from '@/lib/utils';

import { changedStats, NO_CHANGES } from './changedStats';
import { LeagueScoreboard } from './LeagueScoreboard';
import {
  CategoryTotalsGrid,
  ClosestCategoriesStrip,
  MatchupHeadToHeadCard,
  ProvisionalProjectionDisclosure,
} from './MatchupDetailCards';
import {
  type LeagueMatchupsPanelProps,
  type MatchupReadModel,
  type MatchupSide,
} from './matchupTypes';
import { PhoneCategoryResults } from './PhoneCategoryResults';
import { TeamBoxScores } from './TeamBoxScores';

/** How often Live Scoring refetches once the round has started and the tab is visible. */
export const LIVE_SCORING_REFRESH_MS = 60_000;

const LOAD_FAILED = 'Matchups did not load. Try again in a few minutes.';

export function LeagueMatchupsPanel({
  leagueId,
  currentUserId,
  categories = [],
  onOpenSettings,
  timeZone,
  bloodsucker,
  viewerMemberId,
}: LeagueMatchupsPanelProps) {
  const [data, setData] = useState<MatchupReadModel | null>(null);
  // The numbers the last background refresh changed, shaded until the next one.
  const [changed, setChanged] = useState<ReadonlySet<string>>(NO_CHANGES);
  // The last payload shown, read by the refresh timer, whose closure would hold an older one.
  const shownRef = useRef<MatchupReadModel | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState<string | null>(null);
  // When the scores on screen were read, and whether a background refresh has failed since, so a
  // feed that is down says how old the scores are instead of passing them off as live.
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [viewerTeamName, setViewerTeamName] = useState<string>();
  // The address bar's round and matchup (?round=N&matchup=ID). Each choice is a new object, so making
  // the same choice again after a failure asks again.
  const [wanted, setWanted] = useState<RoundChoice>(readRoundChoice);
  const choose = (choice: RoundChoice) => {
    setWanted(choice);
    writeRoundChoice(choice);
  };
  // A link or Back can change the address while the panel stays open.
  const search = useSearchParams()?.toString();
  useEffect(() => {
    const next = readRoundChoice();
    setWanted((current) =>
      current.round === next.round && current.matchupId === next.matchupId ? current : next
    );
  }, [search]);

  // Only the latest request may update the page, so a slow refresh cannot overwrite a newer round.
  const latestRequestRef = useRef(0);
  // A choice still loading is not overtaken by a background refresh, whose failure would drop it.
  const choiceLoadingRef = useRef(false);

  /** A background refresh keeps what is on screen while it loads and if it fails. */
  const loadMatchups = useCallback(
    async ({ background = false }: { background?: boolean } = {}) => {
      if (background && choiceLoadingRef.current) return;
      const requestId = ++latestRequestRef.current;
      if (!background) {
        choiceLoadingRef.current = true;
        setStatus('loading');
        setMessage(null);
        setRefreshFailed(false);
      }
      try {
        const query = new URLSearchParams();
        if (wanted.round) query.set('round', String(wanted.round));
        if (wanted.matchupId) query.set('matchup', wanted.matchupId);
        const search = query.size ? `?${query}` : '';
        const response = await authenticatedFetch(
          `/api/leagues/${leagueId}/matchups${search}`,
          {},
          currentUserId
        );
        // An outage can answer with no body, which is not JSON.
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.success) {
          throw new Error(payload?.error ?? LOAD_FAILED);
        }
        if (requestId !== latestRequestRef.current) return;
        setChanged(background ? changedStats(shownRef.current, payload.data) : NO_CHANGES);
        shownRef.current = payload.data;
        setData(payload.data);
        setLoadedAt(new Date());
        setRefreshFailed(false);
        setStatus('ready');
        setMessage(null);
      } catch (error) {
        if (requestId !== latestRequestRef.current) return;
        // A failed background refresh leaves the last scores up, says how old they are, and the
        // next tick retries.
        if (background) {
          setRefreshFailed(true);
          return;
        }
        setMessage(error instanceof Error ? error.message : LOAD_FAILED);
        setStatus('error');
      } finally {
        if (requestId === latestRequestRef.current) choiceLoadingRef.current = false;
      }
    },
    [currentUserId, leagueId, wanted]
  );

  useEffect(() => {
    void loadMatchups();
  }, [loadMatchups]);

  // No realtime event carries live scores, so poll while a matchup is live, or is due to be: the
  // clock is checked every minute, but nothing is requested before the round starts. Paused while the
  // tab is hidden; showing it again refreshes at once.
  const shownMatchups = [...(data?.matchups ?? []), ...(data?.leagueMatchups ?? [])];
  const anyMatchupLive = shownMatchups.some((matchup) => matchup.status === 'LIVE');
  // A bye is never scored, so it stays SCHEDULED for good and must not keep an old round polling.
  const roundStartsAt = shownMatchups.some(
    (matchup) => matchup.status === 'SCHEDULED' && !('byeMember' in matchup && matchup.byeMember)
  )
    ? (data?.roundContext?.startsAt ?? null)
    : null;
  useEffect(() => {
    if (!anyMatchupLive && !roundStartsAt) return;
    const refresh = () => {
      const started =
        anyMatchupLive || (roundStartsAt !== null && Date.now() >= Date.parse(roundStartsAt));
      if (started && document.visibilityState === 'visible') {
        void loadMatchups({ background: true });
      }
    };
    const intervalId = window.setInterval(refresh, LIVE_SCORING_REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [anyMatchupLive, roundStartsAt, loadMatchups]);

  const viewerSideOf = (matchup: MatchupReadModel['matchups'][number]): MatchupSide | null => {
    if (!viewerMemberId) return null;
    if (matchup.awayMember?.id === viewerMemberId) return 'away';
    return matchup.homeMember?.id === viewerMemberId ? 'home' : null;
  };
  // A phone puts the viewer's own team first, wherever the fixture has it.
  const firstSideOf = (matchup: MatchupReadModel['matchups'][number]): MatchupSide =>
    viewerSideOf(matchup) ?? 'home';
  // The scoreboard has team names only, so the viewer's is kept from his own matchup, which opens
  // first in every round.
  const shownViewerTeam = data?.matchups
    .flatMap(({ homeMember, awayMember }) => [homeMember, awayMember])
    .find((member) => viewerMemberId && member?.id === viewerMemberId)?.teamName;
  if (shownViewerTeam && shownViewerTeam !== viewerTeamName) setViewerTeamName(shownViewerTeam);

  // Another round or matchup loads over the one on screen; only the first load has nothing to show.
  if (status === 'loading' && !data) {
    return (
      <div
        role="status"
        aria-busy="true"
        className="border border-border bg-card p-4 text-sm text-muted-foreground"
      >
        Loading matchups…
      </div>
    );
  }

  return (
    <section
      className="min-w-0 space-y-4"
      aria-labelledby="league-matchups-heading"
      aria-busy={status === 'loading'}
    >
      <div className="flex flex-col gap-3 max-md:flex-row max-md:items-center max-md:justify-between sm:flex-row md:items-start sm:justify-between">
        <div>
          <h2 id="league-matchups-heading" className="heading-section text-foreground">
            Matchups
          </h2>
          <p className="mt-1 text-sm text-muted-foreground max-md:hidden">
            Weekly head-to-head Match Centre across the league scoring categories.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm text-muted-foreground">
            {status === 'loading'
              ? 'Loading…'
              : anyMatchupLive && data?.statsUpdatedAt
                ? statsReadLine(
                    formatLeagueTime(data.statsUpdatedAt, timeZone, 'day'),
                    data.liveStats
                  )
                : null}
          </p>
          {data?.availableRounds?.length ? (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              {/* On a phone the choice itself, "Round 3", is the visible name. */}
              <span className="max-md:sr-only">Round</span>
              <select
                value={status === 'loading' ? (wanted.round ?? data.round) : data.round}
                onChange={(event) => choose({ round: Number(event.target.value) })}
                className={cn(fieldStyles(), 'w-auto font-medium')}
              >
                {data.availableRounds.map((round) => (
                  <option key={round} value={round}>
                    Round {round}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      </div>

      {refreshFailed && (anyMatchupLive || roundStartsAt) && loadedAt ? (
        <p
          role="status"
          className="rounded-md border border-border bg-muted p-3 text-sm text-foreground"
        >
          Couldn’t refresh the scores. These are from{' '}
          <time dateTime={loadedAt.toISOString()}>
            {formatLeagueTime(loadedAt, timeZone, 'time')}
          </time>
          . Trying again every minute.
        </p>
      ) : null}
      {message && (
        <div className="rounded-md border border-destructive-text/30 bg-destructive-soft p-3 text-sm text-destructive-text">
          <p>{message}</p>
          <button
            type="button"
            onClick={() => void loadMatchups()}
            className={buttonStyles({ className: 'mt-2' })}
          >
            Try again
          </button>
        </div>
      )}
      {data?.leagueMatchups ? (
        <LeagueScoreboard
          matchups={data.leagueMatchups}
          viewerBye={data.viewerBye}
          viewerTeamName={viewerTeamName}
          shownId={data.matchups[0]?.id}
          onPick={(matchupId) => choose({ round: data.round, matchupId })}
        />
      ) : null}
      {status === 'error' && !data ? null : data?.matchups.length ? (
        <div className="grid min-w-0 gap-3">
          {data.matchups.map((matchup, index) => (
            <article
              key={matchup.id ?? `matchup-${index}`}
              className="min-w-0 border border-border bg-card p-4"
            >
              {matchup.byeMember ? (
                <div className="text-sm font-medium text-foreground">
                  {matchup.byeMember.teamName ?? 'Team'} has a bye
                </div>
              ) : (
                <div className="space-y-4">
                  {bloodsucker &&
                  shouldWarnOfBloodsucker({
                    matchupStatus: matchup.status,
                    phase: data.roundContext?.phase,
                    roundStatus: data.roundContext?.status,
                    homeMemberId: matchup.homeMember?.id,
                    awayMemberId: matchup.awayMember?.id,
                    bloodsuckerMemberId: bloodsucker.memberId,
                    viewerMemberId,
                  }) ? (
                    <BloodsuckerMatchupWarning bloodsuckerTeamName={bloodsucker.teamName} />
                  ) : null}
                  <MatchupHeadToHeadCard
                    leagueId={leagueId}
                    matchup={matchup}
                    firstSide={firstSideOf(matchup)}
                    lineupSlots={data.lineupSlots}
                    timeZone={timeZone}
                  />
                  {data.noLosersRound && matchup.noLosersClubCounts ? (
                    <ClubResultStrip
                      games={data.noLosersRound.games}
                      counts={matchup.noLosersClubCounts}
                      homeTeamName={matchup.homeMember?.teamName ?? 'Home'}
                      awayTeamName={matchup.awayMember?.teamName ?? 'Away'}
                      timeZone={timeZone}
                    />
                  ) : null}
                  <ClosestCategoriesStrip matchup={matchup} firstSide={firstSideOf(matchup)} />
                  <PhoneCategoryResults matchup={matchup} firstSide={firstSideOf(matchup)} />
                  <CategoryTotalsGrid
                    matchup={matchup}
                    firstSide={firstSideOf(matchup)}
                    isViewer={viewerSideOf(matchup) !== null}
                  />
                  <ProvisionalProjectionDisclosure matchup={matchup} />
                  <TeamBoxScores
                    matchup={matchup}
                    isViewer={
                      data.leagueMatchups?.find(({ id }) => id === matchup.id)?.isViewer ?? true
                    }
                    viewerSide={viewerSideOf(matchup)}
                    lineupHref={lineupHref(leagueId, data.round)}
                    firstSide={firstSideOf(matchup)}
                    changed={changed}
                    timeZone={timeZone}
                  />
                </div>
              )}
            </article>
          ))}
        </div>
      ) : data?.leagueMatchups?.length ? (
        <p className="border border-border bg-card p-4 text-sm text-foreground">
          You have no matchup this round. Pick one above to follow it.
        </p>
      ) : (
        <div className="space-y-4 border border-border bg-card p-4">
          <EmptyState
            message="No weekly matchups are available yet. They appear once the league has at least two teams and the commissioner has set up the fixture."
            action={
              data?.permissions?.canManage && onOpenSettings ? (
                <button type="button" onClick={onOpenSettings} className={buttonStyles()}>
                  Open league settings
                </button>
              ) : undefined
            }
          />
          <CategoryPreviewScore categories={categories} />
        </div>
      )}
    </section>
  );
}
