'use client';

import React from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { PlayerOption } from './waiverHelpers';

export interface WaiverClaimFormProps {
  player: PlayerOption;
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
}

/** The selected row's bid, drop player, Submit and Cancel controls. */
export function WaiverClaimForm({
  player,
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
}: WaiverClaimFormProps): React.JSX.Element {
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`waiver-bid-${player.id}`}
            className="text-xs font-medium text-muted-foreground"
          >
            FAAB bid
          </label>
          <input
            id={`waiver-bid-${player.id}`}
            type="number"
            inputMode="numeric"
            min={minimumBid}
            value={bidAmount}
            onChange={(event) => onBidChange(Math.max(minimumBid, Number(event.target.value) || 0))}
            className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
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
            className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">None</option>
            {rosterDropOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onSubmitClaim?.(player)}
          disabled={
            !onSubmitClaim || submitting || bidBlockedReason !== null || bidAmount < minimumBid
          }
          aria-label={`Submit claim for ${player.name}`}
          className={cn(buttonStyles({ variant: 'primary', size: 'sm' }), 'min-h-11 px-3 text-xs')}
        >
          {submitting ? 'Submitting...' : 'Submit'}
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
      {bidBlockedReason && <p className="text-xs text-muted-foreground">{bidBlockedReason}</p>}
      {submitError && (
        <p role="alert" className="text-xs text-destructive-text">
          {submitError}
        </p>
      )}
    </div>
  );
}
