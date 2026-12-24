'use client';

import type { ReactElement } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Plus, Star, X } from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { buttonStyles } from '@/components/ui/controlStyles';
import {
  BOT_PERSONALITY_LABELS,
  getEffectiveOverall,
  type getTeamRosterAllocation,
  PRACTICE_NINE_CATEGORIES,
  type PracticeByeStackWarning,
  type PracticeCategoryKey,
  type PracticeDraftPlayer,
  type PracticeDraftState,
  type PracticeDraftTeam,
} from '@/lib/draft/practiceDraftEngine';
import { formatByeRounds, formatOverall, type RailTab } from './practiceDraftHelpers';

type RosterAllocation = ReturnType<typeof getTeamRosterAllocation>;

interface PracticeDraftRightRailProps {
  draftState: PracticeDraftState;
  railTab: RailTab;
  onSelectRailTab: (tab: RailTab) => void;
  userTeam: PracticeDraftTeam | null;
  userRosterAllocation: RosterAllocation | null;
  userCategoryProfile: Record<PracticeCategoryKey, number>;
  byeStackWarnings: PracticeByeStackWarning[];
  inspectedPlayer: PracticeDraftPlayer | null;
  puntedCategories: PracticeCategoryKey[];
  queuedPlayers: PracticeDraftPlayer[];
  cheatSheetPlayers: PracticeDraftPlayer[];
  cheatSheetCount: number;
  draftedIdSet: Set<string>;
  onMoveQueueItem: (playerId: string, direction: -1 | 1) => void;
  onToggleQueue: (playerId: string) => void;
  onMoveCheatSheetItem: (playerId: string, direction: -1 | 1) => void;
  onToggleCheatSheet: (playerId: string) => void;
  onClearCheatSheet: () => void;
}

export function PracticeDraftRightRail({
  draftState,
  railTab,
  onSelectRailTab,
  userTeam,
  userRosterAllocation,
  userCategoryProfile,
  byeStackWarnings,
  inspectedPlayer,
  puntedCategories,
  queuedPlayers,
  cheatSheetPlayers,
  cheatSheetCount,
  draftedIdSet,
  onMoveQueueItem,
  onToggleQueue,
  onMoveCheatSheetItem,
  onToggleCheatSheet,
  onClearCheatSheet,
}: PracticeDraftRightRailProps): ReactElement {
  return (
    <aside className="flex min-w-0 flex-col rounded-cut border border-border bg-card p-3.5 lg:col-span-4 xl:col-span-3">
      <div className="flex flex-wrap gap-1 border-b border-border pb-2.5">
        {(
          [
            { id: 'SQUAD', label: `Squad (${userTeam?.picks.length ?? 0})` },
            { id: 'QUEUE', label: `Queue (${queuedPlayers.length})` },
            { id: 'SHEET', label: `Sheet (${cheatSheetCount})` },
            { id: 'LOG', label: `Log (${draftState.picks.length})` },
            { id: 'TEAMS', label: 'Teams' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={railTab === tab.id}
            onClick={() => onSelectRailTab(tab.id)}
            className={buttonStyles({
              variant: railTab === tab.id ? 'primary' : 'outline',
              size: 'sm',
            })}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="-mr-2.5 mt-3 max-h-[60vh] overflow-auto pr-3 [scrollbar-gutter:stable]">
        {railTab === 'SQUAD' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-5 gap-1 text-center text-xs">
              {(['DEF', 'MID', 'RUC', 'FWD', 'BENCH'] as const).map((slot) => {
                const limit = draftState.config.positionLimits[slot];
                const count = userRosterAllocation?.counts[slot] ?? 0;
                const isFull = limit > 0 && count >= limit;
                const isBenchWarning =
                  slot === 'BENCH' &&
                  isFull &&
                  (userRosterAllocation?.unfilledPositions.length ?? 0) > 0;
                return (
                  <div
                    key={slot}
                    className={`rounded-lg border px-1 py-1.5 ${
                      isBenchWarning
                        ? 'border-warning bg-warning-soft text-warning-text'
                        : isFull
                          ? 'border-foreground/30 bg-muted'
                          : 'border-border bg-muted'
                    }`}
                  >
                    <div className="font-semibold">{slot}</div>
                    <div
                      className={`tabular-nums ${
                        isBenchWarning
                          ? 'font-semibold text-warning-text'
                          : isFull
                            ? 'font-semibold text-foreground'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {count}/{limit}
                    </div>
                  </div>
                );
              })}
            </div>

            {userRosterAllocation?.benchFull &&
              userRosterAllocation.unfilledPositions.length > 0 && (
                <div className="flex items-center gap-1.5 rounded-lg border border-warning bg-warning-soft px-2.5 py-1.5 text-xs font-semibold text-warning-text">
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Bench full — open{' '}
                    {userRosterAllocation.unfilledPositions.length === 1 ? 'position' : 'positions'}
                    : {userRosterAllocation.unfilledPositions.join(', ')}
                  </span>
                </div>
              )}

            {/* Bye-stacking warnings */}
            {byeStackWarnings.length > 0 && (
              <div className="flex flex-col gap-1.5">
                {byeStackWarnings.map((warn) => (
                  <div
                    key={warn.round}
                    className="flex items-center gap-1.5 rounded-lg border border-warning bg-warning-soft px-2.5 py-1.5 text-xs font-semibold text-warning-text"
                  >
                    <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Bye stack: {warn.count} players out in R{warn.round}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Live 9-Category Team Strength Meter */}
            <div className="rounded-xl border border-border bg-muted p-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>9-Cat Team Balance</span>
                {inspectedPlayer && (
                  <span className="font-normal text-muted-foreground">
                    + {inspectedPlayer.name.split(' ')[0]}
                  </span>
                )}
              </div>
              <div className="mt-2 flex flex-col gap-1.5">
                {PRACTICE_NINE_CATEGORIES.map((cat) => {
                  const isPunted = puntedCategories.includes(cat.key);
                  const currentZ = userCategoryProfile[cat.key];
                  const previewDelta = inspectedPlayer?.categoryZ?.[cat.key] ?? 0;
                  const clamped = Math.max(-6, Math.min(6, currentZ));
                  const pct = ((clamped + 6) / 12) * 100;
                  return (
                    <div key={cat.key} className="flex items-center gap-2 text-xs">
                      <span
                        className={`w-8 font-semibold text-muted-foreground ${
                          isPunted ? 'line-through' : ''
                        }`}
                      >
                        {cat.short}
                      </span>
                      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-card">
                        <div className="absolute left-1/2 top-0 h-full w-px bg-border" />
                        <div
                          className={`h-full rounded-full transition-all ${
                            isPunted
                              ? 'bg-border'
                              : currentZ >= 1.5
                                ? 'bg-success'
                                : currentZ <= -1
                                  ? 'bg-warning'
                                  : 'bg-foreground'
                          }`}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                      <span className="w-10 text-right font-medium tabular-nums">
                        {formatOverall(currentZ)}
                      </span>
                      {inspectedPlayer &&
                        typeof previewDelta === 'number' &&
                        previewDelta !== 0 && (
                          <span
                            className={`w-10 text-right text-xs tabular-nums ${
                              previewDelta > 0 ? 'text-success' : 'text-muted-foreground'
                            }`}
                          >
                            {previewDelta > 0
                              ? `+${previewDelta.toFixed(1)}`
                              : previewDelta.toFixed(1)}
                          </span>
                        )}
                    </div>
                  );
                })}
              </div>
            </div>

            {(userTeam?.picks.length ?? 0) === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Draft players to watch your 9-category balance update live.
              </p>
            ) : (
              <ul className="divide-y divide-border text-xs">
                {userTeam?.picks.map((pick, index) => {
                  const assignedSpot = userRosterAllocation?.assignments[index];
                  return (
                    <li key={pick.pickNumber} className="flex items-center justify-between py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="w-6 text-muted-foreground">R{pick.round}</span>
                        <ClubSquare club={pick.player.club} />
                        <span className="font-medium">{pick.player.name}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        {assignedSpot === 'BENCH' && (
                          <span className="rounded border border-border bg-card px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
                            BENCH
                          </span>
                        )}
                        <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                          {pick.player.position}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {railTab === 'QUEUE' && (
          <div>
            {queuedPlayers.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Click <Plus className="inline size-3" aria-hidden="true" />Q on any player to queue
                them for your next pick or auto-pick.
              </p>
            ) : (
              <ul className="divide-y divide-border text-xs">
                {queuedPlayers.map((player, index) => (
                  <li key={player.id} className="flex items-center justify-between py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground">{index + 1}.</span>
                      <ClubSquare club={player.club} />
                      <div>
                        <div className="font-medium">{player.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {player.position} · Z{' '}
                          {formatOverall(getEffectiveOverall(player, puntedCategories))}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onMoveQueueItem(player.id, -1)}
                        disabled={index === 0}
                        aria-label={`Move ${player.name} up`}
                        className={buttonStyles({ size: 'sm' })}
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveQueueItem(player.id, 1)}
                        disabled={index === queuedPlayers.length - 1}
                        aria-label={`Move ${player.name} down`}
                        className={buttonStyles({ size: 'sm' })}
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleQueue(player.id)}
                        aria-label={`Remove ${player.name} from queue`}
                        className={buttonStyles({ size: 'sm' })}
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {railTab === 'SHEET' && (
          <div>
            {cheatSheetPlayers.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Click the <Star className="inline size-3.5" aria-hidden="true" /> star on any player
                to build your personal saved Cheat Sheet across mock drafts.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Saved in this browser</span>
                  <button
                    type="button"
                    onClick={onClearCheatSheet}
                    className={buttonStyles({ size: 'sm' })}
                  >
                    Clear all
                  </button>
                </div>
                <ul className="divide-y divide-border text-xs">
                  {cheatSheetPlayers.map((player, index) => {
                    const isTaken = draftedIdSet.has(player.id);
                    return (
                      <li
                        key={player.id}
                        className={`flex items-center justify-between py-2 ${
                          isTaken ? 'text-muted-foreground line-through' : ''
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-muted-foreground">{index + 1}.</span>
                          <ClubSquare club={player.club} />
                          <div>
                            <div className="font-medium">{player.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {player.position} · {formatByeRounds(player.byeRounds)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onMoveCheatSheetItem(player.id, -1)}
                            disabled={index === 0}
                            aria-label={`Move ${player.name} up in cheat sheet`}
                            className={buttonStyles({ size: 'sm' })}
                          >
                            <ArrowUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onMoveCheatSheetItem(player.id, 1)}
                            disabled={index === cheatSheetPlayers.length - 1}
                            aria-label={`Move ${player.name} down in cheat sheet`}
                            className={buttonStyles({ size: 'sm' })}
                          >
                            <ArrowDown className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleCheatSheet(player.id)}
                            aria-label={`Remove ${player.name} from cheat sheet`}
                            className={buttonStyles({ size: 'sm' })}
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}

        {railTab === 'LOG' && (
          <div>
            {draftState.picks.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No picks made yet.</p>
            ) : (
              <ul className="divide-y divide-border text-xs">
                {[...draftState.picks].reverse().map((pick) => {
                  const team = draftState.teams.find((t) => t.id === pick.teamId);
                  const valueDelta = pick.pickNumber - pick.player.rank;
                  return (
                    <li
                      key={pick.pickNumber}
                      className={`flex items-center justify-between gap-2 py-2 ${
                        team?.isUser ? 'font-semibold' : ''
                      }`}
                    >
                      <div className="min-w-0 truncate">
                        <span className="mr-1 text-muted-foreground">#{pick.pickNumber}</span>
                        <span>{team?.name}</span>
                        <span className="mx-1 text-muted-foreground">→</span>
                        <span>{pick.player.name}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {valueDelta >= 5 && (
                          <span className="rounded bg-success-soft px-1.5 py-0.5 text-xs font-semibold text-success">
                            Steal +{valueDelta}
                          </span>
                        )}
                        {valueDelta <= -8 && (
                          <span className="rounded bg-warning-soft px-1.5 py-0.5 text-xs font-semibold text-warning-text">
                            Reach
                          </span>
                        )}
                        <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                          {pick.player.position}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {railTab === 'TEAMS' && (
          <div className="flex flex-col gap-2.5">
            {draftState.teams.map((team) => (
              <div
                key={team.id}
                className={`rounded-xl border p-2.5 text-xs ${
                  team.isUser ? 'ground-sun border-foreground' : 'border-border'
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span>
                    #{team.slot} {team.name}
                  </span>
                  <span className="font-normal text-muted-foreground">
                    {team.personality ? BOT_PERSONALITY_LABELS[team.personality] : 'You'}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {team.picks.length === 0 ? (
                    <span className="text-muted-foreground">No picks yet</span>
                  ) : (
                    team.picks.map((pick) => (
                      <span
                        key={pick.pickNumber}
                        className="ground-white rounded border border-border px-1.5 py-0.5 text-xs"
                      >
                        {pick.player.name} ({pick.player.position})
                      </span>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
