'use client';

import type { ReactElement } from 'react';

import {
  AlertTriangle,
  Bot,
  FastForward,
  LayoutGrid,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { buttonStyles } from '@/components/ui/controlStyles';
import {
  getEffectiveOverall,
  getRoundAndPickInRound,
  getTotalRounds,
  practiceCategoriesOf,
  type PracticeCategoryKey,
  type PracticeDraftPlayer,
  type PracticeDraftState,
  type PracticeDraftTeam,
  type PracticePositionalCliff,
  type PracticeRecommendation,
} from '@/lib/draft/practiceDraftEngine';
import { formatOverall, type PickTrainSlot } from './practiceDraftHelpers';

interface PracticeDraftRoomHeaderProps {
  draftState: PracticeDraftState;
  onClockTeam: PracticeDraftTeam | null;
  isUserTurn: boolean;
  secondsLeft: number;
  picksUntilUser: number | null;
  canUndo: boolean;
  soundEnabled: boolean;
  paused: boolean;
  pickTrainSlots: PickTrainSlot[];
  puntedCategories: PracticeCategoryKey[];
  cliffAlerts: PracticePositionalCliff[];
  recommendations: PracticeRecommendation[];
  checkUserRosterFit: (position: string) => { allowed: boolean; reason?: string };
  onOpenBoard: () => void;
  onUserAutoPick: () => void;
  onSimToUserTurn: () => void;
  onUndoLastPick: () => void;
  onToggleSound: () => void;
  onTogglePaused: () => void;
  onResetDraft: () => void;
  onTogglePuntCategory: (key: PracticeCategoryKey) => void;
  onClearPunts: () => void;
  onInspectPlayer: (playerId: string) => void;
  onDraftPlayer: (player: PracticeDraftPlayer) => void;
}

export function PracticeDraftRoomHeader({
  draftState,
  onClockTeam,
  isUserTurn,
  secondsLeft,
  picksUntilUser,
  canUndo,
  soundEnabled,
  paused,
  pickTrainSlots,
  puntedCategories,
  cliffAlerts,
  recommendations,
  checkUserRosterFit,
  onOpenBoard,
  onUserAutoPick,
  onSimToUserTurn,
  onUndoLastPick,
  onToggleSound,
  onTogglePaused,
  onResetDraft,
  onTogglePuntCategory,
  onClearPunts,
  onInspectPlayer,
  onDraftPlayer,
}: PracticeDraftRoomHeaderProps): ReactElement {
  const { round, pickInRound } = getRoundAndPickInRound(
    draftState.currentPickNumber,
    draftState.config.teamCount
  );
  const totalRounds = getTotalRounds(draftState.config.positionLimits);

  return (
    <>
      {/* Top clock, controls, and horizontal Snake Pick Train */}
      <header
        className={`flex flex-col gap-3 rounded-cut border bg-card p-3.5 ${
          isUserTurn ? 'border-primary shadow-hard' : 'border-border'
        }`}
      >
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold tabular-nums">
              Round {round}/{totalRounds} · Pick #{draftState.currentPickNumber}/
              {draftState.totalPicks} (R{round}.{pickInRound})
            </span>
            <div className="text-sm font-semibold">
              {isUserTurn ? (
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <Sparkles className="size-4" aria-hidden="true" />
                  You&apos;re on the clock!
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Bot className="size-4" aria-hidden="true" />
                  {onClockTeam?.name ?? 'Bot'} picking…
                </span>
              )}
            </div>
            {draftState.config.pickSeconds > 0 && isUserTurn && (
              <span
                className={`rounded-lg border px-2.5 py-0.5 text-sm font-bold tabular-nums ${
                  secondsLeft <= 10
                    ? 'border-warning bg-warning-soft text-warning-text'
                    : 'border-border bg-muted'
                }`}
              >
                {secondsLeft}s
              </span>
            )}
            {!isUserTurn && picksUntilUser !== null && picksUntilUser > 0 && (
              <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                {picksUntilUser} {picksUntilUser === 1 ? 'pick' : 'picks'} until your turn
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={onOpenBoard} className={buttonStyles()}>
              <LayoutGrid className="size-4" aria-hidden="true" />
              Draft Board
            </button>
            {isUserTurn ? (
              <button type="button" onClick={onUserAutoPick} className={buttonStyles()}>
                <Sparkles className="size-4" aria-hidden="true" />
                Auto-pick
              </button>
            ) : (
              <button type="button" onClick={onSimToUserTurn} className={buttonStyles()}>
                <FastForward className="size-4" aria-hidden="true" />
                Sim to my pick
              </button>
            )}
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndoLastPick}
              title="Rewind to your previous pick"
              className={buttonStyles()}
            >
              <Undo2 className="size-4" aria-hidden="true" />
              Undo
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute clock sound' : 'Enable clock sound'}
              title={soundEnabled ? 'Mute clock chime' : 'Enable clock chime'}
              className={buttonStyles()}
            >
              {soundEnabled ? (
                <Volume2 className="size-4" aria-hidden="true" />
              ) : (
                <VolumeX className="size-4" aria-hidden="true" />
              )}
            </button>
            <button type="button" onClick={onTogglePaused} className={buttonStyles()}>
              {paused ? (
                <>
                  <Play className="size-4" aria-hidden="true" />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="size-4" aria-hidden="true" />
                  Pause
                </>
              )}
            </button>
            <button type="button" onClick={onResetDraft} className={buttonStyles()}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>

        {/* Horizontal Snake Pick Train */}
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Draft pick order">
          {pickTrainSlots.map((slot) => (
            <div
              key={slot.pickNumber}
              className={`min-w-[132px] shrink-0 rounded-xl border px-2.5 py-1.5 text-xs ${
                slot.status === 'current'
                  ? 'border-foreground bg-foreground text-background'
                  : slot.team?.isUser && slot.status === 'upcoming'
                    ? 'border-warning bg-warning-soft text-foreground'
                    : slot.status === 'done'
                      ? 'border-border bg-muted text-muted-foreground'
                      : 'border-border bg-card text-foreground'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span>
                  R{slot.round}.{slot.pickInRound}
                </span>
                <span>#{slot.pickNumber}</span>
              </div>
              <div className="mt-0.5 truncate font-semibold">
                {slot.team?.isUser ? 'YOUR PICK' : (slot.team?.name ?? 'Bot')}
              </div>
              <div className="truncate text-xs">
                {slot.pick
                  ? `${slot.pick.player.name} (${slot.pick.player.position})`
                  : slot.status === 'current'
                    ? 'On the clock'
                    : 'Upcoming'}
              </div>
            </div>
          ))}
        </div>
      </header>

      {/* Interactive Punt-Category Bar + Positional Cliff Alerts */}
      <section className="flex flex-col gap-2 rounded-cut border border-border bg-card px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-muted-foreground">
            Punt strategy (click to punt):
          </span>
          {practiceCategoriesOf(draftState.config).map((cat) => {
            const isPunted = puntedCategories.includes(cat.key);
            return (
              <button
                key={cat.key}
                type="button"
                aria-pressed={isPunted}
                onClick={() => onTogglePuntCategory(cat.key)}
                className={buttonStyles({
                  variant: isPunted ? 'primary' : 'outline',
                  size: 'sm',
                  className: isPunted ? 'line-through' : '',
                })}
              >
                {cat.short}
              </button>
            );
          })}
          {puntedCategories.length > 0 && (
            <button type="button" onClick={onClearPunts} className={buttonStyles({ size: 'sm' })}>
              Clear punts
            </button>
          )}
        </div>

        {cliffAlerts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {cliffAlerts.map((cliff) => (
              <span
                key={cliff.position}
                className="inline-flex items-center gap-1 rounded-full border border-warning bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-text"
              >
                <AlertTriangle className="size-3.5" aria-hidden="true" />
                {cliff.position} tier cliff: -{cliff.dropZ} Z after top {cliff.remainingInTier}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Smart Recommended Picks Strip */}
      {recommendations.length > 0 && (
        <section className="flex flex-col gap-2 rounded-cut border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Sparkles className="size-3.5" aria-hidden="true" />
            Suggested picks
          </div>
          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
            {recommendations.map((rec) => {
              const fit = checkUserRosterFit(rec.player.position);
              const effZ = getEffectiveOverall(rec.player, puntedCategories);
              return (
                <div
                  key={rec.player.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted px-2.5 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onInspectPlayer(rec.player.id)}
                    className={buttonStyles({
                      variant: 'outline',
                      size: 'sm',
                      className:
                        'h-auto min-w-0 flex-1 justify-start border-0 bg-transparent p-0 text-left',
                    })}
                  >
                    <ClubSquare club={rec.player.club} />
                    <span className="min-w-0 truncate">
                      <span className="block truncate font-semibold">
                        #{rec.player.rank} {rec.player.name} ({rec.player.position})
                      </span>
                      <span className="block truncate text-xs font-normal text-muted-foreground">
                        {rec.reason} · Z {formatOverall(effZ)}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!isUserTurn || !fit.allowed}
                    onClick={() => onDraftPlayer(rec.player)}
                    className={buttonStyles({ variant: 'primary', size: 'sm' })}
                  >
                    Draft
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
