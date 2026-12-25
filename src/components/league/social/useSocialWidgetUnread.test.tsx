import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  authenticatedFetch: vi.fn(),
  socket: { connected: true, emit: vi.fn(), on: vi.fn(), off: vi.fn() },
}));

vi.mock('@/contexts/SocketContext', () => ({ useSocket: () => mocks.socket }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));

import { useSocialWidgetUnread } from './useSocialWidgetUnread';

describe('useSocialWidgetUnread', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejoins when the unread summary names a season other than the joined one', async () => {
    let activeSeason = 'season-1';
    mocks.socket.emit.mockImplementation(
      (event: string, _request: unknown, acknowledge?: (result: unknown) => void) => {
        if (event === 'social:join') acknowledge?.({ ok: true, seasonId: activeSeason });
      }
    );
    mocks.authenticatedFetch.mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: { seasonId: activeSeason, unread: { chat: 0, conversations: 0 } },
      }),
    }));
    const joins = () => mocks.socket.emit.mock.calls.filter(([event]) => event === 'social:join');

    const { result } = renderHook(() =>
      useSocialWidgetUnread({ leagueId: 'league-1', leagueName: 'League', currentUserId: 'user-1' })
    );
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalled());
    await result.current.refreshUnread();
    expect(joins()).toHaveLength(1);

    // The season changed and the signal never arrived.
    activeSeason = 'season-2';
    await result.current.refreshUnread();

    await waitFor(() => expect(joins()).toHaveLength(2));
  });
});
