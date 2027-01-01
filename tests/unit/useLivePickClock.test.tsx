import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useLivePickClock } from '@/components/draft/useLivePickClock';
import type { LivePickHeaderData } from '@/lib/mappers/draftUiMappers';

const NOW = new Date('2026-12-30T10:00:00.000Z');

const live: LivePickHeaderData = {
  id: 'draft-1',
  currentPick: 1,
  totalPicks: 2,
  round: 1,
  direction: 'FORWARD',
  draftType: 'SNAKE',
  status: 'LIVE',
  pickDeadlineAt: new Date(NOW.getTime() + 41_000).toISOString(),
  participants: [],
  picks: [],
};
const paused: LivePickHeaderData = {
  ...live,
  status: 'PAUSED',
  pickDeadlineAt: null,
  clock: {
    status: 'PAUSED',
    revision: 2,
    durationSeconds: 60,
    serverNow: NOW.toISOString(),
    remainingSeconds: 40,
  },
};

describe('useLivePickClock', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the paused time from the first render that says paused', () => {
    const renders: { phase: string; timeLeft: number }[] = [];
    const { rerender } = renderHook(
      ({ draftData }) => {
        const { timerState, timeLeft } = useLivePickClock({
          draftData,
          timePerPick: 60,
          isYourTurn: false,
        });
        renders.push({ phase: timerState.phase, timeLeft });
      },
      { initialProps: { draftData: live } }
    );
    expect(renders.at(-1)).toEqual({ phase: 'LIVE', timeLeft: 41 });

    renders.length = 0;
    rerender({ draftData: paused });
    // Every render, not only the last: the browser can paint the first one.
    expect(new Set(renders.map(({ phase, timeLeft }) => `${phase} ${timeLeft}`))).toEqual(
      new Set(['PAUSED 40'])
    );
  });

  it('sounds when each of your picks starts and at ten seconds left, once each', () => {
    const onAudioAlert = vi.fn();
    const startingNow = (currentPick: number) => ({
      ...live,
      currentPick,
      pickDeadlineAt: new Date(Date.now() + 12_000).toISOString(),
    });
    const { rerender } = renderHook(
      (props: { draftData: LivePickHeaderData; isYourTurn: boolean }) =>
        useLivePickClock({ ...props, timePerPick: 12, onAudioAlert }),
      { initialProps: { draftData: startingNow(1), isYourTurn: false } }
    );
    act(() => vi.advanceTimersByTime(4_000));
    expect(onAudioAlert).not.toHaveBeenCalled();

    // Back-to-back picks, as on either side of a snake turn.
    for (const pick of [2, 3]) {
      onAudioAlert.mockClear();
      rerender({ draftData: startingNow(pick), isYourTurn: true });
      expect(onAudioAlert.mock.calls).toEqual([['your-turn']]);
      act(() => vi.advanceTimersByTime(4_000));
      expect(onAudioAlert.mock.calls).toEqual([['your-turn'], ['ten-seconds']]);
    }
  });
});
