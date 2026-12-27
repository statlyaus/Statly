import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DraftPlayer } from '@/types/draft';
import type { PickControls } from './PlayerGridRow';

function isPromiseLike(value: void | Promise<void>): value is Promise<void> {
  return Boolean(value && typeof value.then === 'function');
}

export const anyPlayerFits = () => true;

/** Two-step picking: arm a player, then confirm; one selection in flight at a time. */
export function usePlayerPickSelection(
  players: DraftPlayer[],
  canMakePick: boolean,
  onPlayerSelect: (player: DraftPlayer) => void | Promise<void>,
  hasSpot: (player: DraftPlayer) => boolean = anyPlayerFits
) {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [pendingSelectionId, setPendingSelectionId] = useState<string | null>(null);
  const [armedPlayerId, setArmedPlayerId] = useState<string | null>(null);
  const selectionInFlight = pendingSelectionId !== null;

  // Handle player selection
  const handlePlayerSelect = useCallback(
    (player: DraftPlayer) => {
      if (!canMakePick || selectionInFlight) return;

      const clearPendingSelection = () => {
        setPendingSelectionId(null);
        setSelectedPlayerId((currentPlayerId) =>
          currentPlayerId === player.id ? null : currentPlayerId
        );
      };

      setArmedPlayerId(null);
      setPendingSelectionId(player.id);
      setSelectedPlayerId(player.id);

      const selectionResult = onPlayerSelect(player);

      if (isPromiseLike(selectionResult)) {
        void selectionResult.finally(clearPendingSelection);
        return;
      }

      clearPendingSelection();
    },
    [canMakePick, onPlayerSelect, selectionInFlight]
  );

  const handlePlayerArm = useCallback(
    (player: DraftPlayer) => {
      setSelectedPlayerId(player.id);
      setArmedPlayerId(canMakePick && !selectionInFlight && hasSpot(player) ? player.id : null);
    },
    [canMakePick, hasSpot, selectionInFlight]
  );

  const pickControls = useMemo<PickControls>(
    () => ({
      armedPlayerId,
      hasSpot,
      onArm: handlePlayerArm,
      onConfirm: handlePlayerSelect,
      onCancel: () => setArmedPlayerId(null),
    }),
    [armedPlayerId, handlePlayerArm, handlePlayerSelect, hasSpot]
  );

  // An armed pick never outlives the clock or the player's availability.
  useEffect(() => {
    if (!armedPlayerId) return;
    if (!canMakePick || !players.some((player) => player.id === armedPlayerId)) {
      setArmedPlayerId(null);
    }
  }, [armedPlayerId, canMakePick, players]);

  const disarm = useCallback(() => setArmedPlayerId(null), []);

  return {
    selectedPlayerId,
    pendingSelectionId,
    selectionInFlight,
    pickControls,
    handlePlayerArm,
    disarm,
  };
}
