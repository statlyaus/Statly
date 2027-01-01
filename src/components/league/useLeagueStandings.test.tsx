import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));

import type { StandingsData } from './standings/standingsFormat';
import { useLeagueStandings } from './useLeagueStandings';

const standings = (teamName: string) =>
  ({ teams: [{ teamName }], liveRound: null }) as unknown as StandingsData;
const answer = (data: StandingsData) => ({
  ok: true,
  json: async () => ({ success: true, data }),
});

describe('useLeagueStandings', () => {
  beforeEach(() => authenticatedFetchMock.mockReset());

  it('uses what came with the page without asking again', () => {
    const initialStandings = standings('From the page');
    const { result } = renderHook(() =>
      useLeagueStandings({ leagueId: 'league-1', currentUserId: 'user-1', initialStandings })
    );

    expect(result.current.data).toBe(initialStandings);
    expect(authenticatedFetchMock).not.toHaveBeenCalled();
  });

  it('never shows one league the ladder of another, even when its answer is late', async () => {
    let answerFirst: (value: unknown) => void = () => undefined;
    authenticatedFetchMock
      .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce(answer(standings('Second league')));
    const { result, rerender } = renderHook(
      ({ leagueId }) =>
        useLeagueStandings({ leagueId, currentUserId: 'user-1', initialStandings: null }),
      { initialProps: { leagueId: 'league-1' } }
    );

    rerender({ leagueId: 'league-2' });
    await waitFor(() => expect(result.current.data?.teams[0]?.teamName).toBe('Second league'));
    await act(async () => answerFirst(answer(standings('First league'))));

    expect(result.current.data?.teams[0]?.teamName).toBe('Second league');
  });
});
