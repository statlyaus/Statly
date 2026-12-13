import { useCallback, useEffect, useState } from 'react';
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

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent, playerIndex: number) => {
      if (players.length === 0) return;
      switch (event.key) {
        case 'ArrowDown': {
          event.preventDefault();
          const nextIndex = Math.min(playerIndex + 1, players.length - 1);
          setFocusedRow(nextIndex);
          focusRowAction(rowRefs.current[nextIndex], event.target);
          rowRefs.current[nextIndex]?.scrollIntoView({ block: 'center' });
          break;
        }
        case 'ArrowUp': {
          event.preventDefault();
          const prevIndex = Math.max(playerIndex - 1, 0);
          setFocusedRow(prevIndex);
          focusRowAction(rowRefs.current[prevIndex], event.target);
          rowRefs.current[prevIndex]?.scrollIntoView({ block: 'center' });
          break;
        }
        case 'Escape': {
          disarm();
          break;
        }
        case 'Home': {
          event.preventDefault();
          setFocusedRow(0);
          focusRowAction(rowRefs.current[0], event.target);
          rowRefs.current[0]?.scrollIntoView({ block: 'start' });
          break;
        }
        case 'End': {
          event.preventDefault();
          const lastIndex = players.length - 1;
          setFocusedRow(lastIndex);
          focusRowAction(rowRefs.current[lastIndex], event.target);
          rowRefs.current[lastIndex]?.scrollIntoView({ block: 'end' });
          break;
        }
        default:
          break;
      }
    },
    [disarm, players, rowRefs]
  );

  // Focus management
  useEffect(() => {
    if (focusedRow !== null) {
      if (shouldWindowRows) {
        scrollContainerRef.current?.scrollTo?.({
          top: Math.max(0, focusedRow * virtualizedRowHeight - viewportHeight / 2),
          behavior: 'auto',
        });
      } else {
        rowRefs.current[focusedRow]?.scrollIntoView({ block: 'center' });
      }
    }
  }, [
    focusedRow,
    rowRefs,
    scrollContainerRef,
    shouldWindowRows,
    viewportHeight,
    virtualizedRowHeight,
  ]);

  return { focusedRow, setFocusedRow, handleKeyDown };
}
