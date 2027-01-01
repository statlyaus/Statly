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
  onNavigate?: (tab: 'draft' | 'waivers') => void;
  onUnsavedChange?: (changes: number) => void;
  /** The round in the address, read with the page. Without it the panel asks for it. */
  initialData?: MyTeamData | null;
}): React.JSX.Element {
  const { draftCompleted = false, onNavigate } = props;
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
          Loading your team…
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
              message="Your squad is empty. Players arrive through the draft, waivers and trades."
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
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]">
                <div className="min-w-0 lg:sticky lg:top-20">
                  <LineupField
                    spots={spots}
                    assignments={assignments}
                    squadById={squadById}
                    bench={bench}
                    editable={editable}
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
                <div className="min-w-0 space-y-4">
                  <MyTeamLineupTable team={team} />
                  {data.departedPlayers?.length ? (
                    <p className="text-sm text-muted-foreground">
                      Players marked “Left squad” were locked in when they left your team, so they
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
