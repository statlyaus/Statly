import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { usePracticeDraftState } from '@/components/draft/practice/usePracticeDraftState';
import type { PracticeDraftPlayer } from '@/lib/draft/practiceDraftEngine';

const POSITIONS = ['DEF', 'MID', 'RUC', 'FWD'];
const players = Array.from({ length: 200 }, (_, index) => ({
  id: `p${index}`,
  name: `Player ${index}`,
  club: 'Carlton',
  position: POSITIONS[index % POSITIONS.length],
  rank: index + 1,
  overall: 200 - index,
  games: 20,
  perGame: null,
})) as unknown as PracticeDraftPlayer[];

describe('practice draft clock', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('takes one pick, not two, when the clock runs out on back-to-back turns', () => {
    const { result } = renderHook(() => usePracticeDraftState(players));
    // Last of four teams in a snake: picks 4 and 5 are both the user's.
    act(() => {
      result.current.handleSelectTeamCount(4);
      result.current.setUserSlotChoice(4);
      result.current.setPickSeconds(30);
      result.current.setSoundEnabled(false);
    });
    act(() => result.current.startDraft());
    act(() => result.current.handleSimToUserTurn());
    expect(result.current.draftState?.currentPickNumber).toBe(4);

    for (let second = 0; second < 30; second += 1) act(() => vi.advanceTimersByTime(1000));

    expect(result.current.draftState?.currentPickNumber).toBe(5);
    expect(result.current.isUserTurn).toBe(true);
    expect(result.current.secondsLeft).toBe(30);
  });
});
