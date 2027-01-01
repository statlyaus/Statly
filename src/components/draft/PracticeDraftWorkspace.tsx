'use client';

import { useCallback } from 'react';

import PracticeDraftBoardModal from '@/components/draft/PracticeDraftBoardModal';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { PracticeDraftPlayer, PracticeLeaguePreset } from '@/lib/draft/practiceDraftEngine';
import type { PositionFilter } from './practice/practiceDraftHelpers';
import { PracticeDraftPlayerPool } from './practice/PracticeDraftPlayerPool';
import { PracticeDraftReportCard } from './practice/PracticeDraftReportCard';
import { PracticeDraftRightRail } from './practice/PracticeDraftRightRail';
import { PracticeDraftRoomHeader } from './practice/PracticeDraftRoomHeader';
import { PracticeDraftSetupView } from './practice/PracticeDraftSetupView';
import { usePracticeDraftState } from './practice/usePracticeDraftState';

interface PracticeDraftWorkspaceProps {
  players: PracticeDraftPlayer[];
  statsSeason: number | null;
  leaguePresets?: PracticeLeaguePreset[];
  initialLeagueId?: string | null;
  isAuthenticated?: boolean;
}

export default function PracticeDraftWorkspace({
  players,
  statsSeason,
  leaguePresets = [],
  initialLeagueId = null,
  isAuthenticated = true,
}: PracticeDraftWorkspaceProps) {
  const state = usePracticeDraftState(players, { leaguePresets, initialLeagueId });
  const {
    setSearch,
    setPositionFilter,
    setClubFilter,
    setHideUnranked,
    setUseCheatSheetOrder,
    setVisibleLimit,
  } = state;

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearch(value);
      setVisibleLimit(80);
    },
    [setSearch, setVisibleLimit]
  );
  const handlePositionFilterChange = useCallback(
    (pos: PositionFilter) => {
      setPositionFilter(pos);
      setVisibleLimit(80);
    },
    [setPositionFilter, setVisibleLimit]
  );
  const handleClubFilterChange = useCallback(
    (club: string) => {
      setClubFilter(club);
      setVisibleLimit(80);
    },
    [setClubFilter, setVisibleLimit]
  );
  const handleClearFilters = useCallback(() => {
    setSearch('');
    setPositionFilter('ALL');
    setClubFilter('ALL');
    setHideUnranked(false);
    setVisibleLimit(80);
  }, [setClubFilter, setHideUnranked, setPositionFilter, setSearch, setVisibleLimit]);
  const handleToggleCheatSheetOrder = useCallback(
    () => setUseCheatSheetOrder((prev) => !prev),
    [setUseCheatSheetOrder]
  );
  const handleShowMore = useCallback(() => setVisibleLimit((prev) => prev + 80), [setVisibleLimit]);

  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const startDraft = async () => {
    if (
      state.savedActiveDraft &&
      !(await confirm({
        title: 'Start a new practice draft?',
        description: 'You have one you haven’t finished. Starting a new one deletes it.',
        confirmLabel: 'Start new draft',
        tone: 'danger',
      }))
    ) {
      return;
    }
    state.startDraft();
  };
  const resetDraft = async () => {
    const confirmed = await confirm({
      title: 'Reset this practice draft?',
      description: 'Every pick so far is deleted and you go back to setup.',
      confirmLabel: 'Reset draft',
      tone: 'danger',
    });
    if (confirmed) state.handleResetDraft();
  };

  if (!state.draftState) {
    return (
      <>
        {confirmDialog}
        <PracticeDraftSetupView
          playerCount={players.length}
          statsSeason={statsSeason}
          isAuthenticated={isAuthenticated}
          leaguePresets={leaguePresets}
          savedActiveDraft={state.savedActiveDraft}
          savedHistory={state.savedHistory}
          finishedDraftId={state.finishedDraftId}
          teamCount={state.teamCount}
          userSlotChoice={state.userSlotChoice}
          format={state.format}
          presetId={state.presetId}
          customLimits={state.customLimits}
          selectedLeagueName={state.selectedLeagueName}
          pickSeconds={state.pickSeconds}
          botSpeed={state.botSpeed}
          onSelectPreset={state.selectPreset}
          onApplyLeaguePreset={state.applyLeaguePreset}
          onSelectTeamCount={state.handleSelectTeamCount}
          onSelectUserSlotChoice={state.setUserSlotChoice}
          onSelectFormat={state.setFormat}
          onSelectPickSeconds={state.setPickSeconds}
          onSelectBotSpeed={state.setBotSpeed}
          onResumeSavedDraft={state.resumeSavedDraft}
          onDiscardSavedDraft={state.discardSavedDraft}
          onOpenFinishedDraft={state.openFinishedDraft}
          onStartDraft={() => void startDraft()}
        />
      </>
    );
  }

  if (state.draftState.completed) {
    return (
      <>
        {confirmDialog}
        <PracticeDraftReportCard
          draftState={state.draftState}
          userTeam={state.userTeam}
          puntedCategories={state.puntedCategories}
          boardOpen={state.boardOpen}
          copiedRecap={state.copiedRecap}
          onOpenBoard={() => state.setBoardOpen(true)}
          onCloseBoard={() => state.setBoardOpen(false)}
          onCopiedRecapChange={state.setCopiedRecap}
          onStartDraft={() => void startDraft()}
          onBackToSetup={state.closeReport}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-muted text-foreground">
      {confirmDialog}
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 px-3 py-3 sm:px-5 lg:px-6">
        <PracticeDraftRoomHeader
          draftState={state.draftState}
          onClockTeam={state.onClockTeam}
          isUserTurn={state.isUserTurn}
          secondsLeft={state.secondsLeft}
          picksUntilUser={state.picksUntilUser}
          canUndo={(state.userTeam?.picks.length ?? 0) > 0}
          soundEnabled={state.soundEnabled}
          paused={state.paused}
          pickTrainSlots={state.pickTrainSlots}
          puntedCategories={state.puntedCategories}
          cliffAlerts={state.cliffAlerts}
          recommendations={state.recommendations}
          checkUserRosterFit={state.checkUserRosterFit}
          onOpenBoard={() => state.setBoardOpen(true)}
          onUserAutoPick={state.handleUserAutoPick}
          onSimToUserTurn={state.handleSimToUserTurn}
          onUndoLastPick={state.handleUndoLastPick}
          onToggleSound={() => state.setSoundEnabled((prev) => !prev)}
          onTogglePaused={() => state.setPaused((prev) => !prev)}
          onResetDraft={() => void resetDraft()}
          onTogglePuntCategory={state.togglePuntCategory}
          onClearPunts={() => state.setPuntedCategories([])}
          onInspectPlayer={state.setInspectedPlayerId}
          onDraftPlayer={state.handleUserDraft}
        />

        <div className="grid gap-3 lg:grid-cols-12">
          <PracticeDraftPlayerPool
            inspectedPlayer={state.inspectedPlayer}
            inspectedPlayerId={state.inspectedPlayerId}
            filteredPlayers={state.filteredPlayers}
            availableCount={players.length - state.draftedIdSet.size}
            visibleLimit={state.visibleLimit}
            allClubs={state.allClubs}
            search={state.search}
            positionFilter={state.positionFilter}
            clubFilter={state.clubFilter}
            hideUnranked={state.hideUnranked}
            sortKey={state.sortKey}
            categories={state.categories}
            puntedCategories={state.puntedCategories}
            queueIds={state.queueIds}
            cheatSheetIds={state.cheatSheetIds}
            useCheatSheetOrder={state.useCheatSheetOrder}
            isUserTurn={state.isUserTurn}
            userRosterAllocation={state.userRosterAllocation}
            checkUserRosterFit={state.checkUserRosterFit}
            onSearchChange={handleSearchChange}
            onPositionFilterChange={handlePositionFilterChange}
            onClubFilterChange={handleClubFilterChange}
            onHideUnrankedChange={state.setHideUnranked}
            onClearFilters={handleClearFilters}
            onSortKeyChange={state.setSortKey}
            onToggleUseCheatSheetOrder={handleToggleCheatSheetOrder}
            onToggleInspectPlayer={state.setInspectedPlayerId}
            onToggleCheatSheet={state.toggleCheatSheet}
            onToggleQueue={state.toggleQueue}
            onDraftPlayer={state.handleUserDraft}
            onShowMore={handleShowMore}
          />

          <PracticeDraftRightRail
            draftState={state.draftState}
            railTab={state.railTab}
            onSelectRailTab={state.setRailTab}
            userTeam={state.userTeam}
            userRosterAllocation={state.userRosterAllocation}
            userCategoryProfile={state.userCategoryProfile}
            byeStackWarnings={state.byeStackWarnings}
            inspectedPlayer={state.inspectedPlayer}
            puntedCategories={state.puntedCategories}
            queuedPlayers={state.queuedPlayers}
            cheatSheetPlayers={state.cheatSheetPlayers}
            cheatSheetCount={state.cheatSheetIds.length}
            draftedIdSet={state.draftedIdSet}
            onMoveQueueItem={state.moveQueueItem}
            onToggleQueue={state.toggleQueue}
            onMoveCheatSheetItem={state.moveCheatSheetItem}
            onToggleCheatSheet={state.toggleCheatSheet}
            onClearCheatSheet={state.clearCheatSheet}
          />
        </div>
      </div>

      {state.boardOpen && (
        <PracticeDraftBoardModal
          state={state.draftState}
          onClose={() => state.setBoardOpen(false)}
        />
      )}
    </div>
  );
}
