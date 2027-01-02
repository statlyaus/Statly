'use client';

import { Trophy } from 'lucide-react';
import Link from 'next/link';

import { StandingsLadderCompact } from '@/components/league/standings/StandingsLadderCompact';
import { premierOf } from '@/components/league/standings/standingsFormat';
import { CategoryPreviewScore } from '@/components/scores/CategoryPreviewScore';
import { TeamMark } from '@/components/scores/MatchupScore';
import {
  badgeStyles,
  buttonStyles,
  focusOutline,
  tableStyles,
} from '@/components/ui/controlStyles';
import { useIsPhone } from '@/hooks/useIsPhone';
import { teamSymbolFramingOf } from '@/lib/teamSymbol';
import { cn } from '@/lib/utils';
import {
  categoryAggregation,
  FANTASY_CATEGORIES,
  isFantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { LeagueMember } from '@/types/leagues';

import {
  describeLeagueScoringMode,
  DetailRow,
  draftNeedsCommissioner,
  formatLeagueScoringModeLabel,
  isJoinOpen,
  NineCategoryPrimerDisclosure,
  OverviewCard,
  OverviewLoadFailure,
  SetupChecklist,
  ThisRoundCard,
} from './OverviewCards';
import { GroupChatReminderCard } from './GroupChatReminderCard';
import { useLeagueOverviewData } from './useLeagueOverviewData';
import { TradeOffersCard, WaiverPositionCard } from './OverviewSideCards';
import {
  formatLeagueDateTime,
  type LeagueOverviewPanelProps,
  type StandingRow,
} from './overviewSnapshot';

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
  faabRemaining,
  onRetryWaivers,
  onNavigate,
  standings = null,
  onRefreshStandings,
  initialOverview = null,
  isCommissioner = false,
  draftBlockers = [],
}: LeagueOverviewPanelProps): React.JSX.Element {
  const isPhone = useIsPhone();
  const { state, retry } = useLeagueOverviewData({
    leagueId: league.id,
    currentUserId,
    currentMemberId: currentMember?.id,
    initialOverview,
    standingsLive: Boolean(standings?.liveRound),
    onRoundStart: onRefreshStandings,
  });

  const snapshot = state.status === 'ready' ? state.snapshot : null;
  const hasResults =
    snapshot?.standings.some((row) => row.wins + row.losses + row.draws > 0) ?? false;
  const membersById = new Map(activeMembers.map((member) => [member.id, member]));
  const openTeamSlots = Math.max(league.maxTeams - activeMembers.length, 0);
  // A team can leave after the draft. Its place cannot be refilled, so there is nothing to set up.
  const draftCompleted = league.draftReadiness?.status === 'completed';
  const showChecklist =
    isCommissioner &&
    !draftCompleted &&
    ((openTeamSlots > 0 && isJoinOpen(league)) || draftNeedsCommissioner(league, draftBlockers));
  const scheduledDraftLabel = league.draftDate
    ? formatLeagueDateTime(league.draftDate, league.timeZone)
    : null;
  const canOpenDraftFromCard =
    !showChecklist &&
    (league.draftReadiness?.status === 'live' ||
      league.draftReadiness?.status === 'scheduled' ||
      Boolean(league.draftDate));
  const premier = premierOf(standings);

  const checklist = showChecklist ? (
    <SetupChecklist
      league={league}
      memberCount={activeMembers.length}
      draftBlockers={draftBlockers}
      noFixturesYet={Boolean(snapshot && !snapshot.matchup && !hasResults)}
      onNavigate={onNavigate}
    />
  ) : null;

  const reminder = (id?: string) =>
    isCommissioner ? (
      <GroupChatReminderCard
        id={id}
        league={league}
        draftCanStart={!draftNeedsCommissioner(league, draftBlockers)}
        nextLineupLock={snapshot?.nextLineupLock ?? null}
      />
    ) : null;

  const beforeDraft =
    !hasResults && !draftCompleted ? (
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
            <Link
              href={`/drafts/practice?leagueId=${encodeURIComponent(league.id)}`}
              className={buttonStyles({ variant: 'outline', className: 'shrink-0' })}
            >
              Practice mock draft
            </Link>
          </div>
        </div>
        <NineCategoryPrimerDisclosure categoryCount={league.categories.length} />
      </OverviewCard>
    ) : null;

  const matchup =
    snapshot && (snapshot.matchup || hasResults) ? (
      <ThisRoundCard
        snapshot={snapshot}
        currentMember={currentMember}
        timeZone={league.timeZone}
        onNavigate={onNavigate}
      />
    ) : state.status === 'failed' ? (
      <OverviewCard id="overview-matchup-failed-heading" title="Your weekly matchup">
        <OverviewLoadFailure what="matchup" onRetry={retry} retrying={state.retrying} />
      </OverviewCard>
    ) : state.status !== 'loading' && league.categories.length > 0 ? (
      <OverviewCard id="overview-preview-heading" title="Your weekly matchup">
        <div className="px-4 py-4">
          <CategoryPreviewScore categories={league.categories} />
          <p className="mt-3 text-sm text-muted-foreground">
            Each round your team is scored against an opponent across these categories.{' '}
            {describeLeagueScoringMode(league.scoringMode)}
          </p>
        </div>
      </OverviewCard>
    ) : null;

  const ladder =
    snapshot && hasResults ? (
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
    ) : null;

  const teams = (id = 'overview-teams-heading') =>
    ladder ? null : (
      <OverviewCard
        id={id}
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
    );

  const tradeOffers = (id?: string) => (
    <TradeOffersCard
      id={id}
      tradeDigest={tradeDigest}
      onRetryTrades={onRetryTrades}
      retryingTrades={retryingTrades}
      onNavigate={onNavigate}
    />
  );
  const offersWaiting = !tradeDigest || tradeDigest.recent.length > 0;

  const waiverPosition = (id?: string) => (
    <WaiverPositionCard
      id={id}
      waiverPriorityIndex={waiverPriorityIndex}
      waiverPriorityLabel={waiverPriorityLabel}
      waiverPolicyLabel={waiverPolicyLabel}
      waiverClaims={waiverClaims}
      waiversStatus={waiversStatus}
      faabBudget={league.faabBudget ?? null}
      faabRemaining={faabRemaining}
      onRetryWaivers={onRetryWaivers}
      onNavigate={onNavigate}
    />
  );
  const claimsWaiting = waiversStatus === 'error' || waiverClaims.length > 0;

  const details = (
    <LeagueDetailsCard
      league={league}
      activeMembers={activeMembers}
      draftStatusLabel={draftStatusLabel}
      waiverPolicyLabel={waiverPolicyLabel}
      categoryLabels={categoryLabels}
    />
  );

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
            className={buttonStyles({
              variant: 'primary',
              size: 'sm',
            })}
          >
            View Finals bracket
          </button>
        </div>
      ) : null}
      {/* Phones read one column in a different order: the matchup, what waits on the coach, the
          ladder, then the rest. A card that moves is hidden where it was by CSS, from the first
          paint, and rendered again in its phone place once the width is known. Only one copy is ever
          shown or read out, so focus and reading order match what is seen. */}
      <div className="grid items-start gap-5 max-md:gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5 max-md:gap-4">
          {checklist}
          <div className="max-md:hidden empty:hidden">{reminder()}</div>
          {beforeDraft}
          {matchup}
          {state.status === 'loading' && draftCompleted ? (
            // Holds the matchup's place while it loads, so the cards below it do not jump down.
            <div className="flex min-h-80 items-center justify-center border border-border bg-card text-sm text-muted-foreground md:hidden">
              Loading your matchup…
            </div>
          ) : null}
          {isPhone && offersWaiting ? tradeOffers('overview-trades-first-heading') : null}
          {isPhone && claimsWaiting ? waiverPosition('overview-waivers-first-heading') : null}
          {ladder}
          <div className="max-md:hidden empty:hidden">{teams()}</div>
        </div>
        <div className="flex min-w-0 flex-col gap-5 max-md:gap-4">
          <div className={offersWaiting ? 'max-md:hidden' : undefined}>{tradeOffers()}</div>
          <div className={claimsWaiting ? 'max-md:hidden' : undefined}>{waiverPosition()}</div>
          {details}
          {isPhone ? teams('overview-teams-last-heading') : null}
          {isPhone ? reminder('overview-reminder-last-heading') : null}
        </div>
      </div>
    </div>
  );
}

/** The league's team count, draft state, waiver order and scoring categories. */
function LeagueDetailsCard({
  league,
  activeMembers,
  draftStatusLabel,
  waiverPolicyLabel,
  categoryLabels,
}: Pick<
  LeagueOverviewPanelProps,
  'league' | 'activeMembers' | 'draftStatusLabel' | 'waiverPolicyLabel' | 'categoryLabels'
>): React.JSX.Element {
  // Imported teams hold their spots until someone claims them.
  const unclaimedTeams = league.unclaimedMigrationSlotCount ?? 0;
  const freeTeamSlots = Math.max(league.maxTeams - activeMembers.length - unclaimedTeams, 0);
  const draftCompleted = league.draftReadiness?.status === 'completed';
  const categoryEntries =
    league.categories.length > 0
      ? league.categories.map((key, index) => ({
          key,
          label:
            categoryLabels[index] ??
            (isFantasyCategoryKey(key) ? FANTASY_CATEGORIES[key].label : String(key)),
          isLowWins: league.categoryDirections?.[key] === 'LOW_WINS',
          isRatio: isFantasyCategoryKey(key) && categoryAggregation(key).kind === 'ratio',
        }))
      : categoryLabels.map((label, index) => ({
          key: `${label}-${index}`,
          label,
          isLowWins: false,
          isRatio: false,
        }));
  const hasLowWins = categoryEntries.some((entry) => entry.isLowWins);
  const hasRatio = categoryEntries.some((entry) => entry.isRatio);

  return (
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
        <DetailRow label="Scoring">{formatLeagueScoringModeLabel(league.scoringMode)}</DetailRow>
        {league.faabBudget ? (
          <DetailRow label="Waivers">FAAB bidding</DetailRow>
        ) : (
          <DetailRow label="Waiver order">
            <span className="capitalize">{waiverPolicyLabel}</span>
          </DetailRow>
        )}
      </dl>
      <div className="border-t border-border px-4 py-3">
        <h3 className="text-xs font-semibold text-muted-foreground">Scoring categories</h3>
        {hasLowWins || hasRatio ? (
          <>
            <ul
              aria-label="League scoring categories"
              className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm leading-6 text-foreground"
            >
              {categoryEntries.map((entry, index) => (
                <li key={entry.key} className="inline-flex flex-wrap items-center gap-1.5">
                  {index > 0 ? (
                    <span aria-hidden="true" className="text-muted-foreground">
                      ·
                    </span>
                  ) : null}
                  <span>{entry.label}</span>
                  {entry.isLowWins ? (
                    <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
                      Lower wins
                    </span>
                  ) : null}
                  {entry.isRatio ? (
                    <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
                      Team ratio
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {[
                hasLowWins ? 'Lower wins categories go to the smaller team total.' : null,
                hasRatio
                  ? "Team ratio categories pool your active players' totals (effective disposals divided by disposals) rather than averaging percentages."
                  : null,
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
          </>
        ) : (
          <p className="mt-1.5 text-sm leading-6 text-foreground">
            {categoryEntries.map((entry) => entry.label).join(' · ')}
          </p>
        )}
      </div>
    </OverviewCard>
  );
}

/** The matchups read model's own ladder, for when Standings did not load. */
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
                    className={`min-w-0 truncate hover:underline max-md:whitespace-normal max-md:break-words ${focusOutline} ${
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
