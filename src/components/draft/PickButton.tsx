import { useRef } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { DraftPlayer } from '@/types/draft';

import type { PickControls } from './PlayerGridRow';

/** The live draft's two-step pick, on the coach's turn: the first press arms, the second confirms. */
export interface RowPick {
  controls: PickControls;
  /** The room would take a pick right now. */
  enabled: boolean;
  pendingPlayerId: string | null;
}

/** A pick confirmed in a player's card closes the card, so the room's answer to it can be seen. */
export function closeOnConfirm(pick: RowPick, close: () => void): RowPick {
  return {
    ...pick,
    controls: {
      ...pick.controls,
      onConfirm: (player) => {
        close();
        pick.controls.onConfirm(player);
      },
    },
  };
}

export function PickButton({
  player,
  controls,
  enabled,
  pendingPlayerId,
  className,
}: RowPick & { player: DraftPlayer; className?: string }): React.JSX.Element {
  const draftRef = useRef<HTMLButtonElement>(null);
  const armed = controls.armedPlayerId === player.id;
  const hasSpot = controls.hasSpot(player);
  return (
    <>
      <button
        ref={draftRef}
        type="button"
        disabled={!enabled || !hasSpot}
        aria-label={`${!hasSpot ? 'No spot for' : armed ? 'Confirm pick:' : 'Draft'} ${player.name}`}
        onClick={() => (armed ? controls.onConfirm(player) : controls.onArm(player))}
        className={cn(
          buttonStyles({ variant: 'primary', size: 'sm' }),
          'min-h-11',
          className,
          armed && 'bg-warning text-warning-foreground hover:bg-warning/90'
        )}
      >
        {pendingPlayerId === player.id
          ? 'Drafting'
          : !hasSpot
            ? 'No spot'
            : armed
              ? 'Confirm'
              : 'Draft'}
      </button>
      {armed ? (
        <button
          type="button"
          aria-label={`Cancel pick: ${player.name}`}
          onClick={() => {
            controls.onCancel();
            draftRef.current?.focus();
          }}
          className={cn(buttonStyles({ size: 'sm' }), 'min-h-11', className)}
        >
          Cancel
        </button>
      ) : null}
    </>
  );
}
