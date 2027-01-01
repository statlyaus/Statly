'use client';

import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles } from '@/components/ui/controlStyles';
import { LineupField } from './LineupField';
import { MatchupComparisonDisclosure, MatchupStrip, ReadinessRow } from './MyTeamSummary';

import type { MyTeamData } from './myTeamHelpers';
import { MyTeamBenchTable } from './MyTeamBenchTable';
import { MyTeamHeader } from './MyTeamHeader';
import { MyTeamLineupTable } from './MyTeamLineupTable';
import { MyTeamSaveBar } from './MyTeamSaveBar';
import type { ViewedTeam } from './myTeamHelpers';
import { useMyTeamFieldActions } from './useMyTeamFieldActions';
import { useMyTeamLineup } from './useMyTeamLineup';

export type MyTeamPanelState = ReturnType<typeof useMyTeamLineup> &
  ReturnType<typeof useMyTeamFieldActions>;

export function LeagueMyTeamPanel(props: {
  leagueId: string;
  currentUserId?: string;
  /** The league's IANA timezone; the lineup lock time is shown in it. */
  timeZone?: string;
  draftCompleted?: boolean;
  /** Another coach's team, to look at and trade with. */
  viewedTeam?: ViewedTeam;
  onNavigate?: (tab: 'draft' | 'waivers') => void;
  onUnsavedChange?: (changes: number) => void;
  /** The round in the address, read with the page. Without it the panel asks for it. */
  initialData?: MyTeamData | null;
}): React.JSX.Element {
  const { draftCompleted = false, onNavigate, viewedTeam } = props;
  const lineup = useMyTeamLineup(props);
  const actions = useMyTeamFieldActions(lineup);
  const team: MyTeamPanelState = { ...lineup, ...actions };
  const {
    leagueId,
    timeZone,
    data,
    loadError,
    isLoading,
    assignments,
    selection,
    saveState,
    actionMessage,
    setReloadKey,
    fieldCollapsed,
    confirmDialog,
    spots,
    squadById,
    editable,
    summary,
    selectedIds,
    bench,
    dirty,
    outOfPosition,
    isPlayerLocked,
    firstEditableRound,
    goToRound,
    handleFill,
    canFill,
    handleReplace,
    canReplace,
    noFitSlots,
    toggleField,
    spotTargetFor,
    tapSpot,
    benchTargetFor,
    tapBench,
  } = team;

  return (
    <section aria-labelledby="my-team-heading" className="space-y-4 pb-20 sm:pb-0">
      {confirmDialog}
      <MyTeamHeader team={team} />

      {loadError ? (
        <div role="alert" className="border border-border bg-card px-4 py-3 text-sm">
          <p className="font-semibold text-foreground">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className={buttonStyles({ className: 'mt-2' })}
          >
            Try again
          </button>
        </div>
      ) : null}

      {isLoading && !data ? (
        <p
          role="status"
          className="border border-border bg-card px-4 py-6 text-sm text-muted-foreground"
        >
          {viewedTeam ? 'Loading this team…' : 'Loading your team…'}
        </p>
      ) : null}

      {data ? (
        <div className={`space-y-4 ${isLoading ? 'opacity-60' : ''}`} aria-busy={isLoading}>
          <section
            aria-label="Lineup readiness"
            className="overflow-hidden border border-border bg-card"
          >
            <MatchupStrip data={data} leagueId={leagueId} />
            <ReadinessRow
              leagueId={leagueId}
              data={data}
              summary={summary}
              selectedIds={selectedIds}
              editable={editable}
              saveState={saveState}
              dirty={dirty}
              outOfPosition={outOfPosition}
              firstEditableRound={firstEditableRound?.round ?? null}
              onFill={handleFill}
              canFill={canFill}
              onReplace={handleReplace}
              canReplace={canReplace}
              noFitSlots={editable ? noFitSlots : []}
              onGoToRound={(value) => goToRound(String(value))}
              timeZone={timeZone}
              viewOnly={Boolean(viewedTeam)}
            />
            <MatchupComparisonDisclosure
              comparison={data.matchupComparison ?? null}
              round={data.requestedRound}
              statColumns={team.statColumns}
              onFieldTotals={team.onFieldTotals}
            />
          </section>

          {actionMessage ? (
            <p
              role={actionMessage.tone === 'refused' ? 'alert' : 'status'}
              className={`text-sm ${actionMessage.tone === 'refused' ? 'font-semibold text-destructive-text' : 'text-foreground'}`}
            >
              {actionMessage.text}
            </p>
          ) : null}

          {data.rosterPlayers.length === 0 ? (
            <EmptyState
              message={
                viewedTeam
                  ? 'This squad is empty.'
                  : 'Your squad is empty. Players arrive through the draft, waivers and trades.'
              }
              action={
                onNavigate ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(draftCompleted ? 'waivers' : 'draft')}
                    className={buttonStyles({ variant: 'primary' })}
                  >
                    {draftCompleted ? 'Open waivers' : 'Open draft'}
                  </button>
                ) : undefined
              }
              className="border border-border bg-card"
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,28.75rem)_minmax(0,1fr)] min-[108rem]:grid-cols-[minmax(0,38rem)_minmax(0,1fr)]">
                <div className="min-w-0">
                  <LineupField
                    spots={spots}
                    assignments={assignments}
                    squadById={squadById}
                    bench={bench}
                    editable={editable}
                    viewOnly={Boolean(viewedTeam)}
                    selectedSpotId={selection?.kind === 'spot' ? selection.spot.id : null}
                    selectedBenchId={selection?.kind === 'bench' ? selection.playerId : null}
                    isLocked={isPlayerLocked}
                    spotTarget={spotTargetFor}
                    benchTarget={benchTargetFor}
                    onSpot={tapSpot}
                    onBench={tapBench}
                    collapsed={fieldCollapsed}
                    onToggleCollapsed={toggleField}
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                  <MyTeamLineupTable team={team} />
                  {data.departedPlayers?.length ? (
                    <p className="text-sm text-muted-foreground">
                      Players marked “Left squad” were locked in when they left the team, so they
                      keep their spot for this round.
                    </p>
                  ) : null}

                  <MyTeamBenchTable team={team} data={data} />
                </div>
              </div>
            </>
          )}

          {dirty ? <MyTeamSaveBar team={team} /> : null}
          {!dirty && saveState.kind === 'error' ? (
            <p role="alert" className="text-sm font-semibold text-destructive-text">
              Not saved: {saveState.message}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
