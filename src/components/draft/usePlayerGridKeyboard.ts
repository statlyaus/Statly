import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { DraftPlayer } from '@/types/draft';

interface UsePlayerGridKeyboardOptions {
  players: DraftPlayer[];
  rowRefs: React.RefObject<Array<HTMLTableRowElement | null>>;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  shouldWindowRows: boolean;
  viewportHeight: number;
  virtualizedRowHeight: number;
  disarm: () => void;
}

/** Focuses the same button (Watch, Queue, Select) in another row, or its first one that is enabled. */
function focusRowAction(row: HTMLTableRowElement | null | undefined, from: EventTarget) {
  if (!row) return;
  const slot = from instanceof HTMLElement ? from.dataset.rowSlot : undefined;
  const actions = Array.from(
    row.querySelectorAll<HTMLButtonElement>('button[data-row-slot]:not(:disabled)')
  );
  (actions.find((action) => action.dataset.rowSlot === slot) ?? actions[0])?.focus();
}

/**
 * A row is not a control of its own; its buttons are (Apple, Lockups: one target). Arrow, Home and
 * End move focus to the same button in another row; Escape disarms. Enter and Space stay with the
 * focused button.
 */
export function usePlayerGridKeyboard({
  players,
  rowRefs,
  scrollContainerRef,
  shouldWindowRows,
  viewportHeight,
  virtualizedRowHeight,
  disarm,
}: UsePlayerGridKeyboardOptions) {
  const [focusedRow, setFocusedRow] = useState<number | null>(null);

  // A windowed row that was not drawn yet when a key moved to it: it takes focus once it is.
  const pendingFocusRef = useRef<{ index: number; from: EventTarget } | null>(null);

  // Only a key moves the list. Focus alone never does: a press on a row's button focuses it, and
  // moving the list before the release would put another row under the pointer and lose the click.
  const moveToRow = useCallback(
    (index: number, from: EventTarget) => {
      const row = rowRefs.current[index];
      setFocusedRow(index);
      focusRowAction(row, from);
      row?.scrollIntoView({ block: 'center' });
      pendingFocusRef.current = row ? null : { index, from };
      if (shouldWindowRows) {
        scrollContainerRef.current?.scrollTo?.({
          top: Math.max(0, index * virtualizedRowHeight - viewportHeight / 2),
          behavior: 'auto',
        });
      }
    },
    [rowRefs, scrollContainerRef, shouldWindowRows, viewportHeight, virtualizedRowHeight]
  );

  // No dependencies: the row arrives with whichever render the scroll above causes.
  useEffect(() => {
    const pending = pendingFocusRef.current;
    const row = pending && rowRefs.current[pending.index];
    if (!row) return;
    pendingFocusRef.current = null;
    focusRowAction(row, pending.from);
  });

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent, playerIndex: number) => {
      if (players.length === 0) return;
      const lastIndex = players.length - 1;
      const targets: Partial<Record<string, number>> = {
        ArrowDown: Math.min(playerIndex + 1, lastIndex),
        ArrowUp: Math.max(playerIndex - 1, 0),
        Home: 0,
        End: lastIndex,
      };
      const target = targets[event.key];
      if (target !== undefined) {
        event.preventDefault();
        moveToRow(target, event.target);
      } else if (event.key === 'Escape') {
        disarm();
      }
    },
    [disarm, moveToRow, players.length]
  );

  return { focusedRow, setFocusedRow, handleKeyDown };
}
