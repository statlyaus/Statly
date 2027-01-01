import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { useTurnAlerts } from '@/components/draft/useTurnAlerts';

const playClockChime = vi.hoisted(() => vi.fn());
vi.mock('@/components/draft/practice/practiceDraftHelpers', () => ({ playClockChime }));

beforeEach(() => {
  window.localStorage.clear();
  playClockChime.mockClear();
  document.title = 'Draft room | Statly';
});

it('puts your pick in the tab title only while you are on the clock', () => {
  const { rerender, unmount } = renderHook(({ onClock }) => useTurnAlerts(onClock), {
    initialProps: { onClock: false },
  });
  expect(document.title).toBe('Draft room | Statly');
  rerender({ onClock: true });
  expect(document.title).toBe('Your pick | Draft room | Statly');
  rerender({ onClock: false });
  expect(document.title).toBe('Draft room | Statly');
  rerender({ onClock: true });
  unmount();
  expect(document.title).toBe('Draft room | Statly');
});

it('remembers that the clock sound is muted', () => {
  const first = renderHook(() => useTurnAlerts(false));
  act(() => first.result.current.playPickAlert('your-turn'));
  expect(playClockChime).toHaveBeenCalledTimes(1);
  act(() => first.result.current.toggleSound());
  first.unmount();

  const later = renderHook(() => useTurnAlerts(false));
  expect(later.result.current.soundEnabled).toBe(false);
  act(() => later.result.current.playPickAlert('your-turn'));
  expect(playClockChime).toHaveBeenCalledTimes(1);
});
