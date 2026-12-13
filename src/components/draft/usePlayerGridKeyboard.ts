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
  handlePlayerArm: (player: DraftPlayer) => void;
  disarm: () => void;
}

/** Arrow, Home and End move the focused row; Enter or Space arms it; Escape disarms. */
export function usePlayerGridKeyboard({
  players,
  rowRefs,
  scrollContainerRef,
  shouldWindowRows,
  viewportHeight,
  virtualizedRowHeight,
  handlePlayerArm,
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
          rowRefs.current[nextIndex]?.focus();
          rowRefs.current[nextIndex]?.scrollIntoView({ block: 'center' });
          break;
        }
        case 'ArrowUp': {
          event.preventDefault();
          const prevIndex = Math.max(playerIndex - 1, 0);
          setFocusedRow(prevIndex);
          rowRefs.current[prevIndex]?.focus();
          rowRefs.current[prevIndex]?.scrollIntoView({ block: 'center' });
          break;
        }
        case 'Enter':
        case ' ': {
          // Let a focused Confirm, Cancel, Queue or Watch button activate natively.
          if (event.target !== event.currentTarget) break;
          event.preventDefault();
          handlePlayerArm(players[playerIndex]);
          break;
        }
        case 'Escape': {
          disarm();
          break;
        }
        case 'Home': {
          event.preventDefault();
          setFocusedRow(0);
          rowRefs.current[0]?.focus();
          rowRefs.current[0]?.scrollIntoView({ block: 'start' });
          break;
        }
        case 'End': {
          event.preventDefault();
          const lastIndex = players.length - 1;
          setFocusedRow(lastIndex);
          rowRefs.current[lastIndex]?.focus();
          rowRefs.current[lastIndex]?.scrollIntoView({ block: 'end' });
          break;
        }
        default:
          break;
      }
    },
    [disarm, players, handlePlayerArm, rowRefs]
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
