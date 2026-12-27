import { AlertCircle, Clock, ListPlus, Pin, Trash2, X, Zap } from 'lucide-react';

import {
  badgeStyles,
  buttonStyles,
  chipStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { describeClubChange, describePositionChange } from '@/lib/players/positionChange';
import { formatByeRoundsBadge } from '@/lib/players/positionalVorp';
import { getWatchlistTagMeta, parseWatchlistNote } from '@/lib/players/watchlistNotes';
import type { DraftPlayer } from '@/types/draft';
import { getStatlyZPresentation } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';

import { resolveTransferSourceClub } from './playerResearchModel';

import {
  getAvailabilityClassName,
  getAvailabilityLabel,
  getInjuryLabel,
  type WatchlistRow,
} from './watchlistModel';

function WatchlistPlayerMeta({ row }: { row: WatchlistRow }) {
  const statlyZ = row.draftablePlayer
    ? getStatlyZPresentation(row.player)
    : {
        state: 'no-data' as const,
        value: '—',
        accessibleLabel: 'Statly Z unavailable for this drafted or unavailable player',
      };
  const draftable = row.draftablePlayer;
  const positionChange = describePositionChange(
    row.player.position,
    draftable?.previousPosition ?? null
  );
  const clubChange = draftable
    ? describeClubChange(draftable.club, resolveTransferSourceClub(draftable))
    : null;
  const byeBadge = formatByeRoundsBadge(draftable?.byeRounds ?? row.player.byeRounds);

  return (
    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <span className="bg-muted px-1.5 py-0.5 font-medium text-muted-foreground">
        {row.player.position}
      </span>
      <span className="truncate">{row.player.club}</span>
      {positionChange.hasChanged && positionChange.badgeLabel ? (
        <span className={badgeStyles({ tone: 'brand', size: 'xs', caps: false })}>
          {positionChange.badgeLabel}
        </span>
      ) : null}
      {clubChange ? (
        <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
          {clubChange.badgeLabel}
        </span>
      ) : null}
      {byeBadge ? (
        <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
          {byeBadge}
        </span>
      ) : null}
      {typeof row.player.adp === 'number' && <span className="shrink-0">ADP {row.player.adp}</span>}
      <span className="shrink-0" aria-label={statlyZ.accessibleLabel}>
        Statly Z {statlyZ.value}
      </span>
      {statlyZ.state === 'partial' && (
        <span className="shrink-0 border border-border bg-muted px-1.5 py-0.5 text-[0.6875rem] font-medium uppercase">
          Partial
        </span>
      )}
    </div>
  );
}

function WatchlistPlayerSignals({ row }: { row: WatchlistRow }) {
  const injuryLabel = getInjuryLabel(row.player);
  const parsedNote = parseWatchlistNote(row.item.notes);
  const tagMeta = parsedNote.tag ? getWatchlistTagMeta(parsedNote.tag) : null;

  if (!injuryLabel && !tagMeta && !parsedNote.text) return null;

  return (
    <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
      {tagMeta ? (
        <span className={badgeStyles({ tone: tagMeta.badgeTone, size: 'xs', caps: false })}>
          {tagMeta.label}
        </span>
      ) : null}
      {injuryLabel && (
        <span className="inline-flex items-center gap-1 rounded-cut border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-destructive-text">
          <AlertCircle className="h-3 w-3" aria-hidden="true" />
          {injuryLabel}
        </span>
      )}
      {parsedNote.text && (
        <span className="inline-flex items-center gap-1 rounded-cut border border-border bg-muted px-1.5 py-0.5">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {parsedNote.text}
        </span>
      )}
    </div>
  );
}

interface WatchlistRowActionsProps {
  row: WatchlistRow;
  canActOnPlayer: boolean;
  canDraft: boolean;
  hasSpot: (player: DraftPlayer) => boolean;
  isLoading: boolean;
  isQueueMutationPending: boolean;
  isWatchlistPending: boolean;
  isArmed: boolean;
  onArm: (playerId: string | null) => void;
  onAddToQueue?: (player: DraftPlayer) => void | Promise<void>;
  onDraftPlayer: (player: DraftPlayer) => void | Promise<void>;
  onRemoveFromWatchlist: (playerId: string) => void | Promise<void>;
}

// Queue/Cancel and Draft/Confirm fill equal slots, so a pick's two states are the same size.
const slotButton = 'min-h-11 w-full min-w-0 gap-1 whitespace-nowrap px-2 text-xs';

function WatchlistRowActions({
  row,
  canActOnPlayer,
  canDraft,
  hasSpot,
  isLoading,
  isQueueMutationPending,
  isWatchlistPending,
  isArmed,
  onArm,
  onAddToQueue,
  onDraftPlayer,
  onRemoveFromWatchlist,
}: WatchlistRowActionsProps) {
  // A drafted player is gone whatever your team needs, so only one you could still take reads "No spot".
  const noSpot = canActOnPlayer && Boolean(row.draftablePlayer) && !hasSpot(row.draftablePlayer!);
  const draftDisabled = !canActOnPlayer || !canDraft || isLoading || noSpot;

  return (
    // Three fixed slots, so arming a pick swaps Queue for Cancel and Draft for Confirm in place: the
    // row keeps its size and nothing wraps or moves (Apple, Lockups: room to grow).
    <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
      {isArmed ? (
        <button
          type="button"
          onClick={() => onArm(null)}
          className={cn(buttonStyles({ size: 'sm' }), slotButton)}
          aria-label={`Cancel pick: ${row.player.name}`}
        >
          <X className="size-4" aria-hidden="true" />
          Cancel
        </button>
      ) : onAddToQueue ? (
        <button
          type="button"
          onClick={() => {
            if (row.draftablePlayer) void onAddToQueue(row.draftablePlayer);
          }}
          disabled={!canActOnPlayer || row.isQueued || isQueueMutationPending}
          className={cn(buttonStyles({ size: 'sm' }), slotButton)}
          aria-label={
            row.isQueued
              ? `${row.player.name} is already in your draft queue`
              : `Add ${row.player.name} to draft queue`
          }
        >
          <ListPlus className="size-4" aria-hidden="true" />
          {row.isQueued ? 'Queued' : 'Queue'}
        </button>
      ) : null}

      {/* Same two-step pick as the player grid's Select: the first press arms, the second confirms. */}
      <button
        type="button"
        onClick={() => {
          if (!row.draftablePlayer) return;
          if (isArmed) {
            onArm(null);
            void onDraftPlayer(row.draftablePlayer);
          } else {
            onArm(String(row.item.playerId));
          }
        }}
        disabled={draftDisabled}
        className={cn(buttonStyles({ variant: 'primary', size: 'sm' }), slotButton, 'col-start-2')}
        aria-label={
          noSpot
            ? `No spot for ${row.player.name}`
            : isArmed
              ? `Confirm pick: ${row.player.name}`
              : canDraft
                ? `Draft ${row.player.name}`
                : `Cannot draft ${row.player.name} until you are on the clock`
        }
      >
        <Zap className="size-4" aria-hidden="true" />
        {noSpot ? 'No spot' : isArmed ? 'Confirm' : 'Draft'}
      </button>

      <button
        type="button"
        onClick={() => {
          void onRemoveFromWatchlist(String(row.item.playerId));
        }}
        disabled={isWatchlistPending}
        className={cn(buttonStyles(), 'col-start-3 size-11 px-0')}
        aria-label={`Remove ${row.player.name} from watchlist`}
      >
        <Trash2 className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}

export interface WatchlistPlayerRowProps {
  row: WatchlistRow;
  canDraft: boolean;
  hasSpot: (player: DraftPlayer) => boolean;
  isLoading: boolean;
  isQueueMutationPending: boolean;
  pendingWatchlistIds: ReadonlySet<string>;
  armedPlayerId: string | null;
  onArm: (playerId: string | null) => void;
  onAddToQueue?: (player: DraftPlayer) => void | Promise<void>;
  onDraftPlayer: (player: DraftPlayer) => void | Promise<void>;
  onRemoveFromWatchlist: (playerId: string) => void | Promise<void>;
  onInspectPlayer?: (playerId: string) => void;
  isCompared?: boolean;
  isCompareFull?: boolean;
  onToggleCompare?: (playerId: string) => void;
}

export function WatchlistPlayerRow({
  row,
  canDraft,
  hasSpot,
  isLoading,
  isQueueMutationPending,
  pendingWatchlistIds,
  armedPlayerId,
  onArm,
  onAddToQueue,
  onDraftPlayer,
  onRemoveFromWatchlist,
  onInspectPlayer,
  isCompared = false,
  isCompareFull = false,
  onToggleCompare,
}: WatchlistPlayerRowProps) {
  const availabilityLabel = getAvailabilityLabel(row);
  const canActOnPlayer = Boolean(row.draftablePlayer) && !row.isDrafted && !row.isUnavailable;
  const isWatchlistPending = pendingWatchlistIds.has(String(row.item.playerId));

  return (
    <li
      className={cn(
        ' border border-border bg-card px-3 py-2 text-card-foreground transition-colors',
        canActOnPlayer && 'hover:bg-muted/60'
      )}
    >
      <div className="flex items-start gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center bg-muted text-xs font-semibold text-muted-foreground">
          {row.order}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="break-words text-sm font-semibold text-foreground">
                {onInspectPlayer && row.draftablePlayer ? (
                  <button
                    type="button"
                    onClick={() => onInspectPlayer(row.draftablePlayer!.id)}
                    aria-label={`${row.player.name}, view multi-year stats`}
                    className={cn(
                      textLinkStyles,
                      'inline-flex min-h-6 max-sm:min-h-11 cursor-pointer items-center break-words text-left text-sm leading-snug'
                    )}
                  >
                    {row.player.name}
                  </button>
                ) : (
                  row.player.name
                )}
              </h3>
              <WatchlistPlayerMeta row={row} />
            </div>

            <span
              className={cn(
                'shrink-0 border px-1.5 py-0.5 text-[0.6875rem] font-semibold uppercase',
                getAvailabilityClassName(row)
              )}
            >
              {availabilityLabel}
            </span>
          </div>

          <WatchlistPlayerSignals row={row} />
          {onToggleCompare && canActOnPlayer && row.draftablePlayer ? (
            <div className="mt-2">
              <button
                type="button"
                aria-pressed={isCompared}
                disabled={!isCompared && isCompareFull}
                aria-label={`Pin ${row.player.name} to comparison`}
                onClick={() => onToggleCompare(row.draftablePlayer!.id)}
                className={cn(
                  chipStyles({ picked: isCompared }),
                  'min-h-11 gap-1 px-2.5 text-xs disabled:cursor-not-allowed disabled:border-dashed disabled:border-muted-foreground disabled:bg-transparent disabled:text-muted-foreground disabled:hover:bg-transparent'
                )}
              >
                <Pin className="size-3.5" aria-hidden="true" />
                Pin
              </button>
            </div>
          ) : null}
          <WatchlistRowActions
            row={row}
            canActOnPlayer={canActOnPlayer}
            canDraft={canDraft}
            hasSpot={hasSpot}
            isLoading={isLoading}
            isQueueMutationPending={isQueueMutationPending}
            isWatchlistPending={isWatchlistPending}
            isArmed={canActOnPlayer && armedPlayerId === String(row.item.playerId)}
            onArm={onArm}
            onAddToQueue={onAddToQueue}
            onDraftPlayer={onDraftPlayer}
            onRemoveFromWatchlist={onRemoveFromWatchlist}
          />
        </div>
      </div>
    </li>
  );
}
