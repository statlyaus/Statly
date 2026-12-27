import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));

import { useLeagueSocialUnread } from './useLeagueSocialUnread';

const summary = (unread: Record<string, number>) => ({
  ok: true,
  json: async () => ({ data: { unread } }),
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const announce = (detail: Record<string, unknown>) =>
  act(async () => {
    window.dispatchEvent(new CustomEvent('statly:social-read', { detail }));
  });

const counts = (chat: number) => ({ chat, board: 0, activity: 0 });

describe('useLeagueSocialUnread', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authenticatedFetch.mockResolvedValue(
      summary({ chat: 1, conversations: 2, board: 3, activity: 4 })
    );
  });

  async function renderLoaded() {
    const view = renderHook(() => useLeagueSocialUnread('league-1', 'user-1'));
    await waitFor(() => expect(view.result.current).toEqual({ chat: 3, board: 3, activity: 4 }));
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(1);
    return view;
  }

  it('fetches again when a read event carries no counts', async () => {
    const { result } = await renderLoaded();
    mocks.authenticatedFetch.mockResolvedValue(summary({ chat: 0 }));

    await announce({ leagueId: 'league-1' });

    await waitFor(() => expect(result.current).toEqual(counts(0)));
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(2);
  });

  it('uses the counts an event carries without asking the server again', async () => {
    const { result } = await renderLoaded();

    await announce({ leagueId: 'league-1', unread: counts(9), askedAt: performance.now() });

    expect(result.current).toEqual(counts(9));
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(1);
  });

  it('ignores counts for another league', async () => {
    const { result } = await renderLoaded();

    await announce({ leagueId: 'league-2', unread: counts(9), askedAt: performance.now() });

    expect(result.current.chat).toBe(3);
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(1);
  });

  it('does not let an older request overwrite the counts from an event', async () => {
    const slow = deferred<ReturnType<typeof summary>>();
    mocks.authenticatedFetch.mockReturnValue(slow.promise);
    const { result } = renderHook(() => useLeagueSocialUnread('league-1', 'user-1'));

    await announce({ leagueId: 'league-1', unread: counts(9), askedAt: performance.now() + 1 });
    await act(async () => slow.resolve(summary({ chat: 1 })));

    expect(result.current).toEqual(counts(9));
  });

  it('does not let counts asked for before a read overwrite the answer after it', async () => {
    const { result } = await renderLoaded();
    const askedBeforeTheRead = performance.now() - 1000;
    mocks.authenticatedFetch.mockResolvedValue(summary({ chat: 0 }));

    await announce({ leagueId: 'league-1' });
    await waitFor(() => expect(result.current.chat).toBe(0));
    await announce({ leagueId: 'league-1', unread: counts(9), askedAt: askedBeforeTheRead });

    expect(result.current.chat).toBe(0);
  });
});
