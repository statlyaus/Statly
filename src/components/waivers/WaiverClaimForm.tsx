'use client';

import React from 'react';

import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import type { FreeAgentCategoryDirection } from '@/lib/waivers/freeAgentOrder';
import { cn } from '@/lib/utils';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import {
  computeAddDropCategoryDeltas,
  formatDropOptionLabel,
  type PlayerOption,
} from './waiverHelpers';

export interface WaiverClaimFormProps {
  player: PlayerOption;
  visibleCategories?: readonly FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>>;
  isFaab?: boolean;
  bidAmount: number;
  dropPlayerId: string;
  minimumBid: number;
  rosterDropOptions: PlayerOption[];
  submitting: boolean;
  submitError: string | null;
  bidBlockedReason: string | null;
  onSelectPlayer: (playerId: string | null) => void;
  onBidChange: (value: number) => void;
  onDropChange: (value: string) => void;
  onSubmitClaim?: (player: PlayerOption) => void;
  onAddFreeAgent?: (player: PlayerOption) => void;
}

/** What is wrong with a typed bid, or null when it can be submitted. */
function bidError(draft: string, minimumBid: number): string | null {
  if (draft.trim() === '') return `Enter a bid of at least ${minimumBid}.`;
  if (Number(draft) < minimumBid) return `The lowest bid is ${minimumBid}.`;
  if (!/^\d+$/.test(draft.trim())) return 'Bids are whole numbers.';
  return null;
}

/** The selected row's bid, drop player, net category delta, Submit and Cancel controls. */
export function WaiverClaimForm({
  player,
  visibleCategories = [],
  categoryDirections,
  isFaab = true,
  bidAmount,
  dropPlayerId,
  minimumBid,
  rosterDropOptions,
  submitting,
  submitError,
  bidBlockedReason,
  onSelectPlayer,
  onBidChange,
  onDropChange,
  onSubmitClaim,
  onAddFreeAgent,
}: WaiverClaimFormProps): React.JSX.Element {
  // The box keeps what was typed, so it can be cleared to type a new bid; only a valid bid goes up.
  const [draft, setDraft] = React.useState(String(bidAmount));
  const error = isFaab ? bidError(draft, minimumBid) : null;
  const bidId = `waiver-bid-${player.id}`;
  const describedBy = error ? `${bidId}-error` : bidBlockedReason ? `${bidId}-blocked` : undefined;
  const selectedDropPlayer = dropPlayerId
    ? (rosterDropOptions.find((option) => option.id === dropPlayerId) ?? null)
    : null;
  const addDropDeltas = selectedDropPlayer
    ? computeAddDropCategoryDeltas(
        player,
        selectedDropPlayer,
        visibleCategories,
        categoryDirections
      )
    : [];
  const hasInstantAdd = player.waiverOnly === false && Boolean(onAddFreeAgent);

  return (
    <div className="space-y-3">
      <div
        className={cn(
          'grid gap-2',
          isFaab && 'max-md:grid-cols-[6.5rem_minmax(0,1fr)] md:grid-cols-2'
        )}
      >
        {isFaab ? (
          <div>
            <label htmlFor={bidId} className="text-xs font-medium text-muted-foreground">
              <abbr title="Free Agent Acquisition Budget" className="no-underline">
                FAAB
              </abbr>{' '}
              bid
            </label>
            <input
              id={bidId}
              type="number"
              inputMode="numeric"
              min={minimumBid}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (!bidError(event.target.value, minimumBid))
                  onBidChange(Number(event.target.value));
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              className={cn(fieldStyles({ size: 'sm' }), 'mt-1')}
            />
          </div>
        ) : null}
        <div>
          <label
            htmlFor={`waiver-drop-${player.id}`}
            className="text-xs font-medium text-muted-foreground"
          >
            Drop player
          </label>
          <select
            id={`waiver-drop-${player.id}`}
            value={dropPlayerId}
            onChange={(event) => onDropChange(event.target.value)}
            className={cn(fieldStyles(), 'mt-1')}
          >
            <option value="">None</option>
            {rosterDropOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {formatDropOptionLabel(option)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {selectedDropPlayer && addDropDeltas.length > 0 ? (
        <div
          role="region"
          aria-label={`Net per-game change: add ${player.name}, drop ${selectedDropPlayer.name}`}
          className="border-t border-border pt-2"
        >
          <p className="text-xs font-semibold text-foreground">Net per-game change (add vs drop)</p>
          <ul className="mt-1 divide-y divide-border text-xs tabular-nums">
            {addDropDeltas.map((delta) => (
              <li key={delta.category} className="flex items-baseline justify-between gap-2 py-1">
                <span className="font-medium text-muted-foreground" title={delta.label}>
                  {delta.abbrev}
                </span>
                <span
                  className={
                    delta.outcome === 'level'
                      ? 'text-muted-foreground'
                      : 'font-semibold text-foreground'
                  }
                >
                  {delta.signedDelta}{' '}
                  <span className="font-normal text-muted-foreground">{delta.word}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {hasInstantAdd && onAddFreeAgent ? (
        <button
          type="button"
          onClick={() => onAddFreeAgent(player)}
          disabled={submitting}
          aria-label={`Add ${player.name} as free agent`}
          className={buttonStyles({
            variant: 'primary',
            size: 'sm',
            className: 'w-full',
          })}
        >
          {submitting ? 'Adding…' : 'Add now (Free agent)'}
        </button>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onSubmitClaim?.(player)}
          disabled={!onSubmitClaim || submitting || bidBlockedReason !== null || error !== null}
          aria-label={`Submit claim for ${player.name}`}
          className={cn(
            buttonStyles({ variant: hasInstantAdd ? 'outline' : 'primary', size: 'sm' }),
            'min-h-11 px-3 text-xs'
          )}
        >
          {submitting ? 'Submitting claim…' : 'Submit claim'}
        </button>
        <button
          type="button"
          onClick={() => onSelectPlayer(null)}
          disabled={submitting}
          aria-label={`Cancel claim setup for ${player.name}`}
          className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 px-3 text-xs')}
        >
          Cancel
        </button>
      </div>
      {error ? (
        <p id={`${bidId}-error`} className="text-xs font-medium text-destructive-text">
          {error}
        </p>
      ) : null}
      {bidBlockedReason && (
        <p id={`${bidId}-blocked`} className="text-xs text-muted-foreground">
          {bidBlockedReason}
        </p>
      )}
      {submitError && (
        <p role="alert" className="text-xs text-destructive-text">
          {submitError}
        </p>
      )}
    </div>
  );
}
