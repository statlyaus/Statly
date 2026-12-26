'use client';

import Link from 'next/link';
import { Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';

import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { cn } from '@/lib/utils';
import { StandingsLadderCompact } from '@/components/league/standings/StandingsLadderCompact';
import { premierOf, type StandingsData } from '@/components/league/standings/standingsFormat';
import { CategoryPreviewScore } from '@/components/scores/CategoryPreviewScore';
import { TeamMark } from '@/components/scores/MatchupScore';
import { buttonStyles, focusOutline, tableStyles } from '@/components/ui/controlStyles';
import { teamSymbolFramingOf } from '@/lib/teamSymbol';
import type { LeagueMember } from '@/types/leagues';

import {
  DetailRow,
  draftNeedsCommissioner,
  OverviewCard,
  OverviewLoadFailure,
  SetupChecklist,
  ThisRoundCard,
} from './OverviewCards';
import { GroupChatReminderCard } from './GroupChatReminderCard';
import {
  formatLeagueDateTime,
  parseRoundSnapshot,
  type LeagueOverviewPanelProps,
  type OverviewTarget,
  type OverviewWaiverClaimSummary,
  type SnapshotState,
  type StandingRow,
} from './overviewSnapshot';

export { parseRoundSnapshot };
export type { OverviewTarget, OverviewWaiverClaimSummary };

export function LeagueOverviewPanel({
  league,
  activeMembers,
  currentUserId,
  currentMember,
  draftStatusLabel,
  waiverPriorityIndex,
  waiverPriorityLabel,
  waiverPolicyLabel,
  categoryLabels,
  tradeDigest,
  onRetryTrades,
  retryingTrades,
  waiverClaims,
  waiversStatus,
  onRetryWaivers,
  onNavigate,
  isCommissioner = false,
  draftBlockers = [],
}: LeagueOverviewPanelProps): React.JSX.Element {
  const [state, setState] = useState<SnapshotState>({ status: 'loading' });
  const [matchupAttempt, setMatchupAttempt] = useState(0);

  useEffect(() => {
    if (!currentUserId) {
      setState({ status: 'signed-out' });
      return;
    }
    let cancelled = false;
    setState((current) =>
      current.status === 'failed' ? { ...current, retrying: true } : { status: 'loading' }
    );
    authenticatedFetch(`/api/leagues/${encodeURIComponent(league.id)}/matchups`, {}, currentUserId)
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as unknown;
        const snapshot = response.ok ? parseRoundSnapshot(payload, currentMember?.id) : null;
        if (!cancelled)
          setState(
            snapshot ? { status: 'ready', snapshot } : { status: 'failed', retrying: false }
          );
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'failed', retrying: false });
      });
    return () => {
      cancelled = true;
    };
  }, [league.id, currentUserId, currentMember?.id, matchupAttempt]);

  // The ladder comes from the Standings read model, so it matches the Standings tab exactly.
  const [standings, setStandings] = useState<StandingsData | null>(null);
  useEffect(() => {
    if (!currentUserId) {
      setStandings(null);
      return;
    }
    let cancelled = false;
    authenticatedFetch(`/api/leagues/${encodeURIComponent(league.id)}/standings`, {}, currentUserId)
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: StandingsData;
        } | null;
        const data =
          response.ok && payload?.success && Array.isArray(payload.data?.teams)
            ? payload.data
            : null;
        if (!cancelled) setStandings(data ?? null);
      })
      .catch(() => {
        if (!cancelled) setStandings(null);
      });
    return () => {
      cancelled = true;
    };
  }, [league.id, currentUserId]);

  const snapshot = state.status === 'ready' ? state.snapshot : null;
  const hasResults =
    snapshot?.standings.some((row) => row.wins + row.losses + row.draws > 0) ?? false;
  const membersById = new Map(activeMembers.map((member) => [member.id, member]));
  const openTeamSlots = Math.max(league.maxTeams - activeMembers.length, 0);
  // Imported teams hold their spots until someone claims them.
  const unclaimedTeams = league.unclaimedMigrationSlotCount ?? 0;
  const freeTeamSlots = Math.max(openTeamSlots - unclaimedTeams, 0);
  // A team can leave after the draft. Its place cannot be refilled, so there is nothing to set up.
  const draftCompleted = league.draftReadiness?.status === 'completed';
  const showChecklist =
    isCommissioner &&
    !draftCompleted &&
    (openTeamSlots > 0 || draftNeedsCommissioner(league, draftBlockers));
  const scheduledDraftLabel = league.draftDate
    ? formatLeagueDateTime(league.draftDate, league.timeZone)
    : null;
  const canOpenDraftFromCard =
    !showChecklist &&
    (league.draftReadiness?.status === 'live' ||
      league.draftReadiness?.status === 'scheduled' ||
      Boolean(league.draftDate));
  const premier = premierOf(standings);

  return (
    <div>
      <h2 id="league-overview-heading" className="sr-only">
        League overview
      </h2>
      {premier ? (
        <div
          role="status"
          className="mb-5 flex flex-wrap items-center justify-between gap-4 border-2 border-product-ring bg-card px-4 py-4 text-foreground"
        >
          <div className="flex items-center gap-3">
            <Trophy className="size-7 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Season complete · League Premier
              </p>
              <p className="font-display text-2xl font-bold text-foreground">{premier.teamName}</p>
              {premier.note ? (
                <p className="text-sm text-muted-foreground">{premier.note}</p>
              ) : null}
              <p className="text-sm text-muted-foreground">
                Grand Final: {premier.grandFinal.homeTeamName ?? 'Home'}{' '}
                {premier.grandFinal.homeCategoryWins}–{premier.grandFinal.awayCategoryWins}{' '}
                {premier.grandFinal.awayTeamName ?? 'Away'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('standings')}
            className={buttonStyles({ variant: 'primary', size: 'sm' })}
          >
            View Finals bracket
          </button>
        </div>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5">
          {showChecklist ? (
            <SetupChecklist
              league={league}
              memberCount={activeMembers.length}
              draftBlockers={draftBlockers}
              noFixturesYet={Boolean(snapshot && !snapshot.matchup && !hasResults)}
              onNavigate={onNavigate}
            />
          ) : null}

          {isCommissioner ? (
            <GroupChatReminderCard
              league={league}
              draftCanStart={!draftNeedsCommissioner(league, draftBlockers)}
              nextLineupLock={snapshot?.nextLineupLock ?? null}
            />
          ) : null}

          {!hasResults && !draftCompleted ? (
            <OverviewCard id="overview-draft-status-heading" title="Before the draft">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-foreground">
                    {showChecklist
                      ? 'Prepare your draft board'
                      : (scheduledDraftLabel ?? 'Prepare your draft board')}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {league.draftReadiness?.status === 'live'
                      ? 'The draft room is live. Join now to make your picks.'
                      : 'Compare this year, last year, and 2 years ago, check position changes, and queue your targets.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canOpenDraftFromCard ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('draft')}
                      className={buttonStyles({ variant: 'primary', className: 'shrink-0' })}
                    >
                      Open draft
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onNavigate('players')}
                    className={buttonStyles({
                      variant:
                        !showChecklist && !canOpenDraftFromCard && !premier ? 'primary' : 'outline',
                      className: 'shrink-0',
                    })}
                  >
                    Research players
                  </button>
                </div>
              </div>
            </OverviewCard>
          ) : null}

          {snapshot && (snapshot.matchup || hasResults) ? (
            <ThisRoundCard
              snapshot={snapshot}
              currentMember={currentMember}
              timeZone={league.timeZone}
              onNavigate={onNavigate}
            />
          ) : state.status === 'failed' ? (
            <OverviewCard id="overview-matchup-failed-heading" title="Your weekly matchup">
              <OverviewLoadFailure
                what="matchup"
                onRetry={() => setMatchupAttempt((attempt) => attempt + 1)}
                retrying={state.retrying}
              />
            </OverviewCard>
          ) : state.status !== 'loading' && league.categories.length > 0 ? (
            <OverviewCard id="overview-preview-heading" title="Your weekly matchup">
              <div className="px-4 py-4">
                <CategoryPreviewScore categories={league.categories} />
                <p className="mt-3 text-sm text-muted-foreground">
                  Each round your team is scored against an opponent across these categories.
                </p>
              </div>
            </OverviewCard>
          ) : null}

          {snapshot && hasResults ? (
            <OverviewCard
              id="overview-ladder-heading"
              title="Ladder"
              action={{ label: 'Standings', onClick: () => onNavigate('standings') }}
            >
              {standings ? (
                <StandingsLadderCompact data={standings} leagueId={league.id} />
              ) : (
                <LadderTable
                  leagueId={league.id}
                  rows={snapshot.standings}
                  currentMemberId={currentMember?.id}
                  membersById={membersById}
                />
              )}
            </OverviewCard>
          ) : (
            <OverviewCard
              id="overview-teams-heading"
              title="Teams"
              subtitle={`${league.maxTeams}-team league`}
              action={{ label: 'View teams', onClick: () => onNavigate('teams') }}
            >
              <ul aria-label="League teams" className="grid sm:grid-cols-2">
                {activeMembers.slice(0, league.maxTeams).map((member) => (
                  <li
                    key={member.id}
                    className={`flex min-w-0 items-center gap-3 border-b border-border px-4 py-2.5 sm:odd:border-r ${
                      member.userId === currentUserId ? 'ground-sun' : ''
                    }`}
                  >
                    <TeamMark
                      teamName={member.teamName || 'Team'}
                      logoUrl={member.teamLogoUrl ?? null}
                      logoFraming={teamSymbolFramingOf(member)}
                      size="sm"
                    />
                    <span className="min-w-0 break-words text-sm font-semibold text-foreground">
                      {member.teamName || 'Unnamed team'}
                    </span>
                    {member.userId === currentUserId && (
                      <span className="ml-auto shrink-0 text-xs font-semibold text-muted-foreground">
                        Your team
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </OverviewCard>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <OverviewCard
            id="overview-trades-heading"
            title="Trade offers"
            action={{ label: 'Trade centre', onClick: () => onNavigate('trades') }}
          >
            {!tradeDigest ? (
              <OverviewLoadFailure
                what="trade offers"
                onRetry={onRetryTrades}
                retrying={retryingTrades}
              />
            ) : tradeDigest.recent.length > 0 ? (
              <ul className="divide-y divide-border">
                {tradeDigest.recent.map((trade) => (
                  <li key={trade.id} className="px-4 py-2.5">
                    <p className="text-sm font-semibold text-foreground">
                      {trade.teamNames.join(' ↔ ')}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {trade.playerNames.length > 0
                        ? trade.playerNames.join(', ')
                        : 'Player details available in trade centre'}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-3 text-sm text-muted-foreground">No pending trade offers.</p>
            )}
          </OverviewCard>

          <OverviewCard
            id="overview-waivers-heading"
            title="Waiver position"
            action={{ label: 'Waivers', onClick: () => onNavigate('waivers') }}
          >
            <div className="px-4 py-3">
              <p className="font-display text-xl font-bold leading-tight text-foreground">
                {waiverPriorityIndex >= 0 ? waiverPriorityLabel : 'Waiver order pending'}
              </p>
              <p className="text-xs capitalize text-muted-foreground">
                {waiverPolicyLabel} waiver order
              </p>
            </div>
            {waiversStatus === 'loading' ? (
              <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                Checking waiver bids...
              </p>
            ) : waiversStatus === 'error' ? (
              <div className="border-t border-border">
                <OverviewLoadFailure what="waiver bids" onRetry={onRetryWaivers} />
              </div>
            ) : waiverClaims.length > 0 ? (
              <ul className="divide-y divide-border border-t border-border">
                {waiverClaims.map((claim) => (
                  <li
                    key={claim.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <span className="min-w-0 truncate text-sm font-semibold text-foreground">
                      {claim.playerName}
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                      {typeof claim.bidAmount === 'number' ? `$${claim.bidAmount}` : 'Claim'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                {waiverPriorityIndex >= 0
                  ? 'No pending waiver bids.'
                  : 'Your position will appear when the order is set.'}
              </p>
            )}
          </OverviewCard>

          <OverviewCard id="overview-details-heading" title="League details">
            <dl className="divide-y divide-border text-sm">
              <DetailRow label="Teams">
                {activeMembers.length} of {league.maxTeams}
                {!draftCompleted && unclaimedTeams > 0 ? ` · ${unclaimedTeams} to be claimed` : ''}
                {!draftCompleted && freeTeamSlots > 0
                  ? ` · ${freeTeamSlots} ${freeTeamSlots === 1 ? 'slot' : 'slots'} open`
                  : ''}
              </DetailRow>
              <DetailRow label="Draft">{draftStatusLabel}</DetailRow>
              <DetailRow label="Waiver order">
                <span className="capitalize">{waiverPolicyLabel}</span>
              </DetailRow>
            </dl>
            <div className="border-t border-border px-4 py-3">
              <h3 className="text-xs font-semibold text-muted-foreground">Scoring categories</h3>
              <p className="mt-1 text-sm leading-6 text-foreground">{categoryLabels.join(' · ')}</p>
            </div>
          </OverviewCard>
        </div>
      </div>
    </div>
  );
}

function LadderTable({
  leagueId,
  rows,
  currentMemberId,
  membersById,
}: {
  leagueId: string;
  rows: StandingRow[];
  currentMemberId?: string;
  membersById: Map<string, LeagueMember>;
}) {
  return (
    <table className={cn(tableStyles.table, 'table-fixed tabular-nums')}>
      <caption className="sr-only">League ladder</caption>
      <colgroup>
        <col className="w-10 sm:w-12" />
        <col />
        <col className="w-16 sm:w-20" />
        <col className="w-16 sm:w-20" />
      </colgroup>
      <thead>
        <tr className={tableStyles.headRow}>
          <th scope="col" className={cn(tableStyles.th, 'py-2')}>
            <abbr title="Ladder position" className="no-underline">
              Pos
            </abbr>
          </th>
          <th scope="col" className={cn(tableStyles.th, 'px-0 py-2')}>
            Team
          </th>
          <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-2 py-2')}>
            <abbr title="Wins, losses, draws" className="no-underline">
              W–L–D
            </abbr>
          </th>
          <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-3 py-2 sm:px-4')}>
            <abbr title="Category record, won–lost" className="no-underline">
              Cats
            </abbr>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const isYou = row.memberId === currentMemberId;
          const member = membersById.get(row.memberId);
          return (
            <tr key={row.memberId} className={cn(tableStyles.row, 'h-11', isYou && 'ground-sun')}>
              <td
                className={cn(
                  tableStyles.td,
                  'py-0',
                  isYou ? 'font-bold text-foreground' : 'text-muted-foreground'
                )}
              >
                {index + 1}
              </td>
              <th
                scope="row"
                className={cn(tableStyles.td, 'min-w-0 px-0 py-1.5 text-left font-normal')}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <TeamMark
                    teamName={row.teamName}
                    logoUrl={member?.teamLogoUrl ?? row.teamLogoUrl}
                    logoFraming={member ? teamSymbolFramingOf(member) : undefined}
                    size="sm"
                  />
                  <Link
                    href={`/leagues/${encodeURIComponent(leagueId)}/teams/${encodeURIComponent(row.memberId)}`}
                    className={`min-w-0 truncate hover:underline ${focusOutline} ${
                      isYou ? 'font-bold text-foreground' : 'font-semibold text-foreground'
                    }`}
                  >
                    {row.teamName}
                  </Link>
                  {isYou ? <span className="sr-only">(your team)</span> : null}
                </span>
              </th>
              <td
                className={cn(
                  tableStyles.td,
                  tableStyles.number,
                  'whitespace-nowrap px-2 py-0 font-semibold text-foreground'
                )}
              >
                {row.wins}–{row.losses}–{row.draws}
              </td>
              <td
                className={cn(
                  tableStyles.td,
                  tableStyles.number,
                  'whitespace-nowrap px-3 py-0 text-muted-foreground sm:px-4'
                )}
              >
                {row.categoryWins}–{row.categoryLosses}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
