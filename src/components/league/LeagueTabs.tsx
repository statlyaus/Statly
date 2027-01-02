'use client';

import { Suspense, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LEAGUE_PAGE_WIDTH, LeagueHeader } from '@/components/league/LeagueHeader';
import { LeagueOverviewPanel } from '@/components/league/overview/LeagueOverviewPanel';
import type { LeagueOverviewSnapshot } from '@/components/league/overview/overviewSnapshot';
import { useLeagueStandings } from '@/components/league/useLeagueStandings';
import { LeagueTeamsPanel } from '@/components/league/LeagueTeamsPanel';
import { BloodsuckerBanner } from '@/components/league/bloodsucker/BloodsuckerBanner';
import { useBloodsuckerSummary } from '@/components/league/bloodsucker/useBloodsuckerSummary';
import type { MatchupReadModel } from '@/components/league/matchups/matchupTypes';
import type { WaiverBootstrapResponse } from '@/components/waivers/useLeagueWaivers';
import type { LeaguePlayersPreview } from '@/components/league/players/researchPreview';
import type { MyTeamData } from '@/components/league/myteam/myTeamHelpers';
import type { StandingsData } from '@/components/league/standings/standingsFormat';
import type { League, LeagueMember } from '@/types/leagues';
import { SectionErrorBoundary } from '@/components/ui/ErrorBoundary';
import { useLeaveGuard } from '@/components/ui/useLeaveGuard';
import type {
  LeagueTradeCentreSnapshot,
  LeagueTradeDigest,
} from '@/server/leagues/trades/tradeContracts';
import {
  LeagueMatchupsPanel,
  LeagueMyTeamPanel,
  LeaguePanelError,
  LeaguePanelLoading,
  LeaguePlayersResearchPanel,
  LeagueSettingsPanel,
  LeagueStandingsPanel,
  LeagueTradeCentrePanel,
  LeagueWaiversContainer,
  TeamSettingsPanel,
} from './leagueTabPanels';
import { getDraftStatusLabel, isLeaguePreDraft, type TabType } from './leagueTabModel';
import { LeaguePhoneTabBar } from './LeaguePhoneTabBar';
import { LeagueTabNav } from './LeagueTabNav';
import { LeagueDraftTab } from './LeagueDraftTab';
import { readRoundChoice } from './roundChoice';
import { useLeagueOverviewFacts, useLeagueTabs } from './useLeagueTabs';
import { useOverviewWaiverClaims } from './useOverviewWaiverClaims';

interface LeagueTabsProps {
  league: League;
  members: LeagueMember[];
  currentUserId?: string;
  onMembersChange?: (members: LeagueMember[]) => void;
  initialTradeCentre?: LeagueTradeCentreSnapshot | null;
  initialTradeCentreError?: string | null;
  initialTradeDigest?: LeagueTradeDigest | null;
  initialOverview?: LeagueOverviewSnapshot | null;
  initialMatchups?: MatchupReadModel | null;
  initialStandings?: StandingsData | null;
  initialLineup?: MyTeamData | null;
  initialWaivers?: WaiverBootstrapResponse | null;
  initialPlayers?: Promise<LeaguePlayersPreview | null> | null;
  initialTab?: string;
}

export default function LeagueTabs({
  league,
  members,
  currentUserId,
  onMembersChange,
  initialTradeCentre = null,
  initialTradeCentreError = null,
  initialTradeDigest = null,
  initialOverview = null,
  initialMatchups = null,
  initialStandings = null,
  initialLineup = null,
  initialWaivers = null,
  initialPlayers = null,
  initialTab,
}: LeagueTabsProps): React.JSX.Element {
  const {
    activeTab,
    handleTabChange,
    tabGroups,
    currentMember,
    isAdmin,
    canAccessCompetitionRules,
    selectedPlayerId,
    selectedPlayerOwnerMemberId,
    selectedPosition,
  } = useLeagueTabs({
    league,
    members,
    currentUserId,
    initialTradeCentre,
    initialTradeDigest,
    initialTab,
  });
  // My Team and the two settings tabs unmount when the tab changes, and what is not saved with them.
  const [unsavedMoves, setUnsavedMoves] = useState(0);
  const [unsavedSettings, setUnsavedSettings] = useState(false);
  const { leave, dialog: leaveDialog } = useLeaveGuard({
    active: unsavedMoves > 0 || unsavedSettings,
    description: unsavedSettings
      ? 'Your changes to these settings are not saved yet and will be lost.'
      : `${unsavedMoves === 1 ? 'One lineup change is' : `${unsavedMoves} lineup changes are`} not confirmed yet and will be lost.`,
    cancelLabel: 'Keep editing',
  });
  const openTab = (tab: TabType) => {
    // The open tab again drops a chosen round, which would lose that round's changes.
    if (tab === activeTab && !readRoundChoice().round) handleTabChange(tab);
    else void leave(() => handleTabChange(tab));
  };
  const isBloodsuckerLeague = league.leagueFormat === 'BLOODSUCKER';
  const { summary: bloodsuckerSummary, failed: bloodsuckerFailed } = useBloodsuckerSummary(
    league.id,
    isBloodsuckerLeague,
    currentUserId,
    activeTab
  );
  const {
    overviewWaiverClaims,
    overviewWaiversStatus,
    overviewFaabRemaining,
    retryOverviewWaivers,
  } = useOverviewWaiverClaims(league.id, currentUserId, activeTab === 'overview');
  // The page reads the trade digest on the server, so a retry asks the server for the page again.
  const router = useRouter();
  const [retryingTrades, startTradesRetry] = useTransition();
  const {
    activeMembers,
    waiverPriorityIndex,
    waiverPriorityLabel,
    waiverPolicyLabel,
    categoryLabels,
    waiverMembersIndex,
  } = useLeagueOverviewFacts(league, members, currentMember);
  const standings = useLeagueStandings({
    leagueId: league.id,
    currentUserId,
    activeTab,
    initialStandings,
  });
  const draftReadiness = league.draftReadiness ?? null;
  const isPreDraft = isLeaguePreDraft(league);

  return (
    <div>
      {leaveDialog}
      <LeagueHeader
        league={league}
        members={members}
        currentUserId={currentUserId}
        standings={standings.data}
      />
      <LeagueTabNav
        fullWidth
        activeTab={activeTab}
        tabGroups={tabGroups}
        onTabChange={openTab}
        preDraft={isPreDraft}
      />
      <LeaguePhoneTabBar
        activeTab={activeTab}
        tabGroups={tabGroups}
        onTabChange={openTab}
        preDraft={isPreDraft}
      />

      {/* Tab Content */}
      <div className={`${LEAGUE_PAGE_WIDTH} py-4 md:py-7`}>
        <SectionErrorBoundary
          name={`League ${activeTab} panel`}
          resetKeys={[activeTab]}
          maxRetries={2}
          fallback={({ error, resetError, retryCount, maxRetries }) => (
            <LeaguePanelError
              error={error}
              resetError={resetError}
              retryCount={retryCount}
              maxRetries={maxRetries}
              onReturnToOverview={() => openTab('overview')}
            />
          )}
        >
          {/* #1343: on every tab, so a granted bite is seen wherever the manager is. */}
          {isBloodsuckerLeague ? (
            <div className="mb-4 empty:hidden">
              <BloodsuckerBanner
                leagueId={league.id}
                summary={bloodsuckerSummary}
                failed={bloodsuckerFailed}
                compact={activeTab !== 'overview'}
              />
            </div>
          ) : null}
          {activeTab === 'overview' && (
            <LeagueOverviewPanel
              league={league}
              activeMembers={activeMembers}
              currentUserId={currentUserId}
              currentMember={currentMember}
              draftStatusLabel={getDraftStatusLabel(draftReadiness?.status)}
              waiverPriorityIndex={waiverPriorityIndex}
              waiverPriorityLabel={waiverPriorityLabel}
              waiverPolicyLabel={waiverPolicyLabel}
              categoryLabels={categoryLabels}
              tradeDigest={initialTradeDigest}
              onRetryTrades={() => startTradesRetry(() => router.refresh())}
              retryingTrades={retryingTrades}
              waiverClaims={overviewWaiverClaims}
              waiversStatus={overviewWaiversStatus}
              faabRemaining={overviewFaabRemaining}
              onRetryWaivers={retryOverviewWaivers}
              onNavigate={openTab}
              standings={standings.data}
              onRefreshStandings={standings.refresh}
              initialOverview={initialOverview}
              isCommissioner={isAdmin}
              draftBlockers={draftReadiness?.blockers ?? []}
            />
          )}

          {activeTab === 'players' && (
            // Waits for what the page is still sending, which must not hold back the page itself.
            <Suspense fallback={<LeaguePanelLoading label="player research" />}>
              <LeaguePlayersResearchPanel
                key={league.id}
                initialPreview={initialPlayers}
                league={league}
                currentUserId={currentUserId}
                onOpenDraft={() => openTab('draft')}
              />
            </Suspense>
          )}

          {activeTab === 'teams' && (
            <LeagueTeamsPanel
              league={league}
              members={members}
              currentUserId={currentUserId}
              onMembersChange={onMembersChange}
            />
          )}

          {activeTab === 'matchups' && (
            <LeagueMatchupsPanel
              key={league.id}
              leagueId={league.id}
              currentUserId={currentUserId}
              categories={league.categories}
              onOpenSettings={() => openTab('league-settings')}
              timeZone={league.timeZone}
              bloodsucker={bloodsuckerSummary?.bloodsucker ?? null}
              viewerMemberId={bloodsuckerSummary?.viewer.memberId ?? currentMember?.id ?? null}
              initialData={initialMatchups}
            />
          )}

          {activeTab === 'lineup' && (
            <LeagueMyTeamPanel
              key={league.id}
              leagueId={league.id}
              currentUserId={currentUserId}
              timeZone={league.timeZone}
              draftCompleted={draftReadiness?.status === 'completed'}
              onNavigate={openTab}
              onUnsavedChange={setUnsavedMoves}
              initialData={initialLineup}
            />
          )}

          {activeTab === 'standings' && (
            <LeagueStandingsPanel
              league={league}
              members={members}
              currentUserId={currentUserId}
              standings={standings}
            />
          )}

          {activeTab === 'trades' && (
            <LeagueTradeCentrePanel
              leagueId={league.id}
              currentUserId={currentUserId}
              initialSnapshot={initialTradeCentre}
              initialError={initialTradeCentreError}
              requestedPlayerId={selectedPlayerId}
              ownerMemberId={selectedPlayerOwnerMemberId}
            />
          )}

          {activeTab === 'waivers' && (
            <LeagueWaiversContainer
              key={league.id}
              initialData={initialWaivers}
              leagueId={league.id}
              currentUserId={currentUserId}
              membersIndex={waiverMembersIndex}
              selectedCategories={league.categories}
              initialPlayerId={selectedPlayerId}
              initialPosition={selectedPosition}
              timeZone={league.timeZone}
              isCommissioner={isAdmin}
            />
          )}

          {activeTab === 'draft' && (
            <LeagueDraftTab
              league={league}
              members={members}
              currentUserId={currentUserId}
              onOpenPlayersResearch={() => openTab('players')}
            />
          )}

          {activeTab === 'team-settings' && (
            <TeamSettingsPanel
              league={league}
              currentUserId={currentUserId}
              currentMember={currentMember}
              onMemberChange={(nextMember) => {
                const nextMembers = members.map((member) =>
                  member.id === nextMember.id ? { ...member, ...nextMember } : member
                );
                onMembersChange?.(nextMembers);
              }}
              onUnsavedChange={setUnsavedSettings}
            />
          )}

          {activeTab === 'league-settings' && (
            <LeagueSettingsPanel
              league={league}
              memberCount={members.length}
              isAdmin={isAdmin}
              canAccessCompetitionRules={canAccessCompetitionRules}
              isActive
              currentUserId={currentUserId}
              onUnsavedChange={setUnsavedSettings}
            />
          )}
        </SectionErrorBoundary>
      </div>
    </div>
  );
}
