import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchApi = vi.hoisted(() => vi.fn());

vi.mock('@/contexts/SocketContext', () => ({
  useSocket: () => null,
  useSocketReconnectExhausted: () => false,
}));
vi.mock('@/lib/api', () => ({ fetchApi }));

import { DraftProvider, useDraft } from '@/contexts/DraftContext';

type Room = ReturnType<typeof useDraft>;
type Request = { method?: string; body?: string };

let room: Room;
function RoomProbe() {
  room = useDraft();
  return <div data-testid="name">{room.draft?.name}</div>;
}

const available = ['player-1', 'player-2', 'player-3'].map((id) => ({
  id,
  name: `Name ${id}`,
  position: 'MID',
  club: 'Sydney',
  isAvailable: true,
}));

const watched = {
  id: 'watch-1',
  playerId: 'player-1',
  priority: 4,
  notes: 'Old note',
  addedAt: '2026-06-01T00:00:00.000Z',
  player: { id: 'player-1', name: 'Saved Name', position: 'DEF', club: 'Carlton' },
};

/** Answers the room's reads; writes go to `onWrite`, which can hold, answer or fail them. */
function mockServer(onWrite: (endpoint: string, body: unknown) => unknown = () => ({})) {
  fetchApi.mockImplementation(async (endpoint: string, init?: Request) => {
    if (init?.method) return onWrite(endpoint, init.body ? JSON.parse(init.body) : undefined);
    if (endpoint === 'drafts/draft-1/pre-queue') {
      return { data: { queue: [{ playerId: 'player-3', rank: 1 }] } };
    }
    if (endpoint === 'drafts/draft-1/watchlist') return { data: { watchlist: [watched] } };
    if (endpoint.startsWith('drafts/draft-1/players')) {
      return { data: { players: available, pagination: { hasMore: false } } };
    }
    return { data: {} };
  });
}

const writes = () =>
  fetchApi.mock.calls
    .filter(([, init]) => (init as Request | undefined)?.method)
    .map(([endpoint, init]) => [init.method, endpoint, init.body && JSON.parse(init.body)]);

async function openRoom() {
  render(
    <DraftProvider
      draftId="draft-1"
      userId="user-1"
      initialSnapshot={
        {
          draft: {
            id: 'draft-1',
            name: 'Live Draft',
            leagueId: 'league-1',
            status: 'LIVE',
            currentPick: 7,
            totalPicks: 20,
            round: 1,
            direction: 'FORWARD',
          },
          participants: [
            { id: 'member-1', userId: 'user-1', displayName: 'Tester', slot: 1, queue: [] },
          ],
          availablePlayers: available,
          picks: [],
          ts: 1,
        } as any
      }
    >
      <RoomProbe />
    </DraftProvider>
  );
  await act(async () => {});
  expect(room.watchlistItems).toHaveLength(1);
}

const watchlistItem = (playerId: string) =>
  room.watchlistItems.find((item) => item.playerId === playerId);

describe('draft room command requests', () => {
  beforeEach(() => {
    fetchApi.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('sends a pick with the overall pick it is for', async () => {
    mockServer();
    await openRoom();
    await act(() => room.makePick('player-1'));
    expect(writes()).toEqual([
      ['POST', 'drafts/draft-1/picks', { playerId: 'player-1', expectedOverall: 7 }],
    ]);
  });

  it('sends the whole queue in order with the queue it started from', async () => {
    mockServer();
    await openRoom();
    await act(() => room.updateQueue(['player-2', 'player-3', 'player-2'], ['player-3']));
    expect(writes()).toEqual([
      [
        'PUT',
        'drafts/draft-1/pre-queue',
        {
          queue: [
            { playerId: 'player-2', rank: 1 },
            { playerId: 'player-3', rank: 2 },
          ],
          basePlayerIds: ['player-3'],
        },
      ],
    ]);
  });

  it('adds a player to the watchlist with the next priority and no note', async () => {
    mockServer();
    await openRoom();
    await act(() => room.toggleWatchlist('player-2'));
    expect(writes()).toEqual([
      ['POST', 'drafts/draft-1/watchlist', { playerId: 'player-2', priority: 5 }],
    ]);
  });

  it('sends the player id as it was given when adding, and as text when saving a note', async () => {
    mockServer();
    await openRoom();
    await act(async () => {
      await room.addToWatchlist({ toString: () => 'player-2', toJSON: () => 'raw-id' } as any);
    });
    await act(async () => {
      await room.saveWatchlistNote!(
        { toString: () => 'player-3', toJSON: () => 'raw-id' } as any,
        'Hi'
      );
    });
    expect(writes().map(([, , body]) => body.playerId)).toEqual(['raw-id', 'player-3']);
  });

  it('takes a watched player off the list', async () => {
    mockServer();
    await openRoom();
    await act(() => room.toggleWatchlist('player-1'));
    expect(writes()).toEqual([['DELETE', 'drafts/draft-1/watchlist?playerId=player-1', undefined]]);
    expect(room.watchlistItems).toEqual([]);
  });

  it('saves a trimmed note on a new player with a priority', async () => {
    mockServer();
    await openRoom();
    await act(() => room.saveWatchlistNote!('player-2', '  Sleeper  '));
    expect(writes()).toEqual([
      ['POST', 'drafts/draft-1/watchlist', { playerId: 'player-2', priority: 5, notes: 'Sleeper' }],
    ]);
  });

  it('clears the note of a watched player, keeping its place, date and player', async () => {
    let finish: (value: unknown) => void = () => undefined;
    mockServer(() => new Promise((resolve) => (finish = resolve)));
    await openRoom();
    let saving: Promise<void>;
    await act(async () => {
      saving = room.saveWatchlistNote!('player-1', '   ');
    });

    expect(writes()).toEqual([
      ['POST', 'drafts/draft-1/watchlist', { playerId: 'player-1', notes: '' }],
    ]);
    expect(room.pendingWatchlistPlayerIds).toEqual(['player-1']);
    expect(watchlistItem('player-1')).toMatchObject({
      id: 'watch-1',
      priority: 4,
      addedAt: watched.addedAt,
      player: watched.player,
    });
    expect(watchlistItem('player-1')?.notes).toBeUndefined();

    await act(async () => {
      finish({ data: { watchlistItem: { ...watched, notes: 'From the server' } } });
      await saving;
    });
    expect(watchlistItem('player-1')?.notes).toBe('From the server');
    expect(room.pendingWatchlistPlayerIds).toEqual([]);
  });

  it('saves a note on a player who has left the pool, but does not add one', async () => {
    mockServer();
    await openRoom();
    await act(() => room.addToWatchlist('gone'));
    expect(writes()).toEqual([]);
    await act(() => room.saveWatchlistNote!('gone', 'Late'));
    expect(writes()).toHaveLength(1);
  });

  it.each(['player-1', 'player-2'])(
    'undoes a failed watchlist change to %s and throws',
    async (id) => {
      mockServer(() => Promise.reject(new Error('Offline')));
      await openRoom();
      const before = watchlistItem(id);
      await act(() => expect(room.toggleWatchlist(id)).rejects.toThrow('Offline'));
      expect(watchlistItem(id)).toEqual(before);
      expect(room.pendingWatchlistPlayerIds).toEqual([]);
      expect(room.error).toBeNull();
    }
  );

  it('puts the old note back and throws when a note on a watched player fails', async () => {
    mockServer(() => Promise.reject(new Error('Offline')));
    await openRoom();
    const before = watchlistItem('player-1');
    await act(() => expect(room.saveWatchlistNote!('player-1', 'New')).rejects.toThrow('Offline'));
    expect(watchlistItem('player-1')).toEqual(before);
    expect(room.pendingWatchlistPlayerIds).toEqual([]);
  });

  it('removes a new player and throws when their note fails', async () => {
    mockServer(() => Promise.reject('no reason'));
    await openRoom();
    await act(() =>
      expect(room.saveWatchlistNote!('player-2', 'New')).rejects.toThrow(
        'Failed to save watchlist note'
      )
    );
    expect(watchlistItem('player-2')).toBeUndefined();
    expect(room.pendingWatchlistPlayerIds).toEqual([]);
  });

  it('keeps the same commands while the room changes, and they act on the room as it is now', async () => {
    mockServer((_endpoint, body) => {
      const { playerId, priority } = (body ?? {}) as { playerId?: string; priority?: number };
      return playerId
        ? { data: { watchlistItem: { id: `watch-${playerId}`, playerId, priority } } }
        : {};
    });
    await openRoom();
    const { makePick, toggleWatchlist, updateQueue } = room;

    await act(() => toggleWatchlist('player-2'));
    expect(watchlistItem('player-2')?.priority).toBe(5);
    expect(room.makePick).toBe(makePick);
    expect(room.toggleWatchlist).toBe(toggleWatchlist);
    expect(room.updateQueue).toBe(updateQueue);

    await act(() => toggleWatchlist('player-2'));
    expect(watchlistItem('player-2')).toBeUndefined();
    expect(screen.getByTestId('name')).toHaveTextContent('Live Draft');
  });
});
