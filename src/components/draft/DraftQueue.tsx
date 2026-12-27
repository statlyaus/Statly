'use client';

import React, { useCallback, useId, useMemo, useState } from 'react';
import { ListPlus, Pencil, Pin, Trash2, Upload, X } from 'lucide-react';
import type { DraftPlayer } from '@/types/draft';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { MoveButtons, SortableList, moveItem } from '@/components/ui/SortableList';
import { describeClubChange, describePositionChange } from '@/lib/players/positionChange';
import {
  computeByeStackWarningsForPlayers,
  formatByeRoundsBadge,
  formatInjurySummary,
} from '@/lib/players/positionalVorp';
import { cn } from '@/lib/utils';

import { MAX_COMPARISON_PLAYERS } from './playerComparisonModel';
import { resolveTransferSourceClub } from './playerResearchModel';
import { QueueBulkImportModal } from './QueueBulkImportModal';

interface DraftQueueProps {
  queue: string[];
  availablePlayers: DraftPlayer[];
  onQueueUpdate: (queue: string[]) => Promise<void | boolean>;
  isLoading: boolean;
  showAvailableList?: boolean;
  onInspectPlayer?: (playerId: string) => void;
  comparedPlayerIds?: readonly string[];
  onToggleCompare?: (playerId: string) => void;
}

export default function DraftQueue({
  queue,
  availablePlayers,
  onQueueUpdate,
  isLoading,
  showAvailableList = true,
  onInspectPlayer,
  comparedPlayerIds = [],
  onToggleCompare,
}: DraftQueueProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const isCompareFull = comparedPlayerIds.length >= MAX_COMPARISON_PLAYERS;
  const queueTitleId = useId();
  const addTitleId = useId();
  const { confirm: confirmInPage, dialog: confirmDialog } = useConfirmDialog();
  // The queue being saved stays on screen until the save settles, so a moved player stays where it
  // was put. A failed save falls back to the room's queue, which owns the error and the retry.
  const [pendingQueue, setPendingQueue] = useState<string[] | null>(null);
  const controlsDisabled = isLoading || pendingQueue !== null;
  const shownQueue = pendingQueue ?? queue;

  const playersById = useMemo(() => {
    const byId = new Map<string, DraftPlayer>();
    for (const player of availablePlayers) {
      if (!byId.has(player.id)) byId.set(player.id, player);
    }
    return byId;
  }, [availablePlayers]);
  const queueEntries = shownQueue.map((playerId) => ({
    playerId,
    player: playersById.get(playerId),
  }));
  const byeStackWarnings = computeByeStackWarningsForPlayers(
    queueEntries
      .map((entry) => entry.player)
      .filter((player): player is DraftPlayer => Boolean(player))
  );

  const commitQueue = useCallback(
    async (nextQueue: string[]) => {
      if (controlsDisabled) return;

      setPendingQueue(nextQueue);
      try {
        await onQueueUpdate(nextQueue);
      } catch {
        // The room-level mutation boundary owns recoverable feedback. Keep this local control
        // resilient when a caller rejects so fire-and-forget queue actions never leak a promise.
      } finally {
        setPendingQueue(null);
      }
    },
    [controlsDisabled, onQueueUpdate]
  );

  const commitQueueForImport = useCallback(
    async (nextQueue: string[]) => {
      if (controlsDisabled) {
        throw new Error('Wait for the current queue save to finish, then try again.');
      }

      setPendingQueue(nextQueue);
      try {
        const result = await onQueueUpdate(nextQueue);
        if (result === false) {
          throw new Error('Imported rankings could not be saved. Try again.');
        }
      } finally {
        setPendingQueue(null);
      }
    },
    [controlsDisabled, onQueueUpdate]
  );

  const handleMovePlayer = useCallback(
    (from: number, to: number) => {
      void commitQueue(moveItem(shownQueue, from, to));
    },
    [commitQueue, shownQueue]
  );

  const handleRemovePlayer = useCallback(
    (playerId: string) => {
      void commitQueue(shownQueue.filter((id) => id !== playerId));
    },
    [commitQueue, shownQueue]
  );

  const handleClearQueue = useCallback(() => {
    void confirmInPage({
      title: 'Clear your queue?',
      description: 'Every player comes off your queue.',
      confirmLabel: 'Clear queue',
      tone: 'danger',
    }).then((confirmed) => {
      if (confirmed) void commitQueue([]);
    });
  }, [commitQueue, confirmInPage]);

  const handleAddToQueue = useCallback(
    (player: DraftPlayer) => {
      if (shownQueue.includes(player.id)) return;

      void commitQueue([...shownQueue, player.id]);
    },
    [commitQueue, shownQueue]
  );

  const availableForQueue = useMemo(() => {
    if (!showAvailableList) return [];
    const queuedIds = new Set(shownQueue);
    return availablePlayers.filter((player) => !queuedIds.has(player.id) && player.isAvailable);
  }, [availablePlayers, showAvailableList, shownQueue]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {confirmDialog}
      <QueueBulkImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        availablePlayers={availablePlayers}
        currentQueue={shownQueue}
        onCommitQueue={commitQueueForImport}
        isBusy={controlsDisabled}
      />
      <section className="p-3" aria-labelledby={queueTitleId} aria-busy={controlsDisabled}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={queueTitleId} className="text-sm font-semibold text-foreground">
              Draft queue
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {controlsDisabled
                ? 'Saving queue…'
                : queueEntries.length === 0
                  ? 'Build your auto-pick priority list.'
                  : `${queueEntries.length} queued`}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              disabled={controlsDisabled || availablePlayers.length === 0}
              className={cn(buttonStyles(), 'size-11 px-0')}
              aria-label="Import custom rankings to draft queue"
              title="Import rankings"
            >
              <Upload aria-hidden="true" className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(!isEditing)}
              disabled={controlsDisabled}
              className={cn(buttonStyles(), 'size-11 px-0')}
              aria-label={isEditing ? 'Finish editing draft queue' : 'Edit draft queue'}
              title={isEditing ? 'Done' : 'Edit'}
            >
              {isEditing ? (
                <X aria-hidden="true" className="size-5" />
              ) : (
                <Pencil aria-hidden="true" className="size-5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleClearQueue}
              disabled={queueEntries.length === 0 || controlsDisabled}
              className={cn(buttonStyles(), 'size-11 px-0')}
              aria-label="Clear draft queue"
              title="Clear"
            >
              <Trash2 aria-hidden="true" className="size-5" />
            </button>
          </div>
        </div>

        {byeStackWarnings.length > 0 ? (
          <div
            role="status"
            className={cn(alertStyles({ tone: 'info' }), 'mt-3 space-y-1 p-2.5 text-xs')}
          >
            {byeStackWarnings.map((warning) => (
              <p key={warning.round}>
                <span className="font-semibold">
                  Bye stack: {warning.count} queued players share the R{warning.round} bye
                </span>{' '}
                ({warning.playerNames.slice(0, 4).join(', ')}
                {warning.playerNames.length > 4 ? ` +${warning.playerNames.length - 4}` : ''}).
              </p>
            ))}
          </div>
        ) : null}

        {queueEntries.length === 0 ? (
          <div className="mt-3 px-3 py-5 text-center">
            <ListPlus className="mx-auto h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-foreground">Your queue is empty</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {showAvailableList
                ? 'Add players below in the order you want them drafted.'
                : 'Queue players from the player list, in the order you want them drafted.'}
            </p>
          </div>
        ) : (
          <SortableList
            items={queueEntries}
            getId={(entry) => entry.playerId}
            getName={(entry) => entry.player?.name ?? 'Queued player'}
            onMove={handleMovePlayer}
            busy={controlsDisabled}
            label="Queued players"
            className="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto pr-3 max-md:max-h-none max-md:overflow-visible max-md:pr-0 max-md:[scrollbar-gutter:auto] [scrollbar-gutter:stable]"
            rowClassName="rounded-md border border-border bg-card px-3 py-2 text-card-foreground transition-colors"
            renderRow={({ playerId, player }, index, handle) => {
              const posChange = player
                ? describePositionChange(player.position, player.previousPosition)
                : null;
              const clubChange = player
                ? describeClubChange(player.club, resolveTransferSourceClub(player))
                : null;
              const byeBadge = player ? formatByeRoundsBadge(player.byeRounds) : null;
              const injurySummary = player ? formatInjurySummary(player) : null;
              const isCompared = player ? comparedPlayerIds.includes(player.id) : false;

              return (
                <>
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold text-muted-foreground">
                      {index + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      <h3 className="break-words text-sm font-semibold text-foreground">
                        {onInspectPlayer && player ? (
                          <button
                            type="button"
                            onClick={() => onInspectPlayer(player.id)}
                            aria-label={`${player.name}, view multi-year stats`}
                            className={cn(
                              textLinkStyles,
                              'inline-flex min-h-6 max-sm:min-h-11 cursor-pointer items-center break-words text-left text-sm leading-snug'
                            )}
                          >
                            {player.name}
                          </button>
                        ) : (
                          (player?.name ?? 'Queued player')
                        )}
                      </h3>
                      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        {player ? (
                          <>
                            <span className="rounded-md bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                              {player.position}
                            </span>
                            <span className="truncate">{player.club}</span>
                            {posChange?.hasChanged && posChange.badgeLabel ? (
                              <span
                                className={badgeStyles({ tone: 'brand', size: 'xs', caps: false })}
                              >
                                {posChange.badgeLabel}
                              </span>
                            ) : null}
                            {clubChange ? (
                              <span
                                className={badgeStyles({
                                  tone: 'neutral',
                                  size: 'xs',
                                  caps: false,
                                })}
                              >
                                {clubChange.badgeLabel}
                              </span>
                            ) : null}
                            {byeBadge ? (
                              <span
                                className={badgeStyles({
                                  tone: 'neutral',
                                  size: 'xs',
                                  caps: false,
                                })}
                              >
                                {byeBadge}
                              </span>
                            ) : null}
                            {typeof player.adp === 'number' ? (
                              <span className="shrink-0">ADP {player.adp}</span>
                            ) : null}
                            {injurySummary ? (
                              <span
                                className={badgeStyles({
                                  tone: 'warning',
                                  size: 'xs',
                                  caps: false,
                                })}
                              >
                                {injurySummary}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span>Player details loading</span>
                        )}
                      </div>
                    </div>

                    {onToggleCompare && player ? (
                      <button
                        type="button"
                        aria-pressed={isCompared}
                        disabled={!isCompared && isCompareFull}
                        aria-label={`Pin ${player.name} to comparison`}
                        onClick={() => onToggleCompare(player.id)}
                        className={cn(
                          chipStyles({ picked: isCompared }),
                          'min-h-11 shrink-0 gap-1 px-2.5 text-xs disabled:cursor-not-allowed disabled:border-dashed disabled:border-muted-foreground disabled:bg-transparent disabled:text-muted-foreground disabled:hover:bg-transparent'
                        )}
                      >
                        <Pin className="size-3.5" aria-hidden="true" />
                        Pin
                      </button>
                    ) : null}

                    {handle}
                  </div>

                  {isEditing && (
                    <div className="mt-2 flex justify-end gap-2">
                      <MoveButtons
                        name={player?.name ?? 'queued player'}
                        index={index}
                        count={queueEntries.length}
                        listName="queue"
                        busy={controlsDisabled}
                        onMove={handleMovePlayer}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemovePlayer(playerId)}
                        disabled={controlsDisabled}
                        className={cn(buttonStyles(), 'size-11 shrink-0 px-0')}
                        aria-label={`Remove ${player?.name ?? 'queued player'} from queue`}
                      >
                        <X aria-hidden="true" className="size-5" />
                      </button>
                    </div>
                  )}
                </>
              );
            }}
          />
        )}
      </section>

      {showAvailableList ? (
        <section
          className="flex min-h-0 flex-1 flex-col border-t border-border p-3"
          aria-labelledby={addTitleId}
          aria-busy={controlsDisabled}
        >
          <div className="min-w-0">
            <h2 id={addTitleId} className="text-sm font-semibold text-foreground">
              Add to queue
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {availableForQueue.length} available players
            </p>
          </div>

          {availableForQueue.length === 0 ? (
            <p className="mt-3 px-3 py-4 text-center text-sm text-muted-foreground">
              No available players to add.
            </p>
          ) : (
            <ol className="mt-3 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
              {availableForQueue.slice(0, 50).map((player) => (
                <li
                  key={player.id}
                  className="rounded-md border border-border bg-card px-3 py-2 text-card-foreground"
                >
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words text-sm font-semibold text-foreground">
                        {player.name}
                      </h3>
                      <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="rounded-md bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
                          {player.position}
                        </span>
                        <span className="truncate">{player.club}</span>
                        {player.adp && <span className="shrink-0">ADP {player.adp}</span>}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAddToQueue(player)}
                      disabled={controlsDisabled}
                      className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 shrink-0 px-3 text-xs')}
                      aria-label={`Add ${player.name} to queue`}
                    >
                      Add
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}
    </div>
  );
}
