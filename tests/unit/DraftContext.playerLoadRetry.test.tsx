import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchApi } = vi.hoisted(() => ({ fetchApi: vi.fn() }));

vi.mock('@/contexts/SocketContext', () => ({
  useSocket: () => null,
  useSocketReconnectExhausted: () => false,
}));

vi.mock('@/lib/api', () => ({ fetchApi }));

import { DraftProvider, useDraft } from '@/contexts/DraftContext';

// Paused, so no poll or draft update can cause a read: only a retry can.
const DRAFT = {
  id: 'draft-1',
  name: 'Quiet Draft',
  leagueId: 'league-1',
  status: 'PAUSED',
  currentPick: 1,
  totalPicks: 4,
  round: 1,
  direction: 'FORWARD',
};

const scoredPlayer = (id: string) => ({
  id,
  name: id,
  position: 'MID',
  club: 'Sydney',
  isAvailable: true,
  statlyZScore: 0,
});

type PlayersRead = {
  season: string | null;
  pageSize: number;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

/** Every players read the room has made, in order. Each stays pending until a test settles it. */
let playersReads: PlayersRead[];

const readsFor = (season: string | null) => playersReads.filter((read) => read.season === season);

const latestRead = () => {
  const read = playersReads.at(-1);
  if (!read) throw new Error('The room has made no players read');
  return read;
};

async function answer(read: PlayersRead, playerIds: string[], hasMore = false) {
  await act(async () => {
    read.resolve({
      success: true,
      data: {
        players: playerIds.map(scoredPlayer),
        statSeason: Number(read.season ?? 2025),
        statSeasons: [2024, 2025],
        pagination: { hasMore },
      },
    });
  });
}

async function fail(read: PlayersRead) {
  await act(async () => {
    read.reject(new Error('Service unavailable'));
  });
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function press(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
}

function Probe() {
  const draft = useDraft();
  return (
    <div>
      <div data-testid="players">{draft.availablePlayers.map((player) => player.id).join(',')}</div>
      <div data-testid="error">{draft.error ?? ''}</div>
      <button type="button" onClick={() => void draft.setStatSeason(2024)}>
        2024
      </button>
      <button type="button" onClick={() => void draft.setStatSeason(2025)}>
        2025
      </button>
      <button type="button" onClick={() => void draft.forceRefresh()}>
        Refresh
      </button>
    </div>
  );
}

const shownPlayers = () => screen.getByTestId('players').textContent;

async function openRoom(availablePlayers: ReturnType<typeof scoredPlayer>[]) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <DraftProvider
        draftId="draft-1"
        userId="user-1"
        initialSnapshot={{
          draft: DRAFT as any,
          participants: [],
          availablePlayers: availablePlayers as any,
          picks: [],
          ts: 1,
        }}
      >
        <Probe />
      </DraftProvider>
    );
  });
  return view;
}

describe('DraftProvider failed player loads', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    playersReads = [];
    fetchApi.mockReset();
    fetchApi.mockImplementation((endpoint: string) => {
      const url = new URL(endpoint, 'https://statly.test/');
      if (url.pathname === '/drafts/draft-1/players') {
        return new Promise((resolve, reject) => {
          playersReads.push({
            season: url.searchParams.get('statSeason'),
            pageSize: Number(url.searchParams.get('pageSize')),
            resolve,
            reject,
          });
        });
      }
      return Promise.resolve({ success: true, data: DRAFT });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('recovers a failed season load with no draft update', async () => {
    await openRoom([scoredPlayer('initial')]);
    await press('2024');
    await fail(latestRead());
    expect(shownPlayers()).toBe('');
    expect(screen.getByTestId('error').textContent).toBe('');

    await wait(1000);

    expect(readsFor('2024')).toHaveLength(2);
    await answer(latestRead(), ['pool-2024']);
    expect(shownPlayers()).toBe('pool-2024');

    await wait(60_000);
    expect(readsFor('2024')).toHaveLength(2);
  });

  it('recovers a failed first load of the room', async () => {
    await openRoom([]);
    expect(playersReads).toHaveLength(1);
    await fail(latestRead());

    await wait(1000);

    expect(playersReads).toHaveLength(2);
    await answer(latestRead(), ['pool']);
    expect(shownPlayers()).toBe('pool');
  });

  it('loads the rest of the pool when only the first page landed', async () => {
    await openRoom([]);
    await answer(latestRead(), ['first'], true);
    expect(latestRead().pageSize).toBe(1000);
    await fail(latestRead());
    expect(shownPlayers()).toBe('first');

    await wait(1000);
    await answer(latestRead(), ['first'], true);
    await answer(latestRead(), ['first', 'rest']);

    expect(shownPlayers()).toBe('first,rest');
  });

  it('waits longer after each failure, up to 15 seconds', async () => {
    await openRoom([scoredPlayer('initial')]);
    await press('2024');

    for (const delay of [1000, 2000, 4000, 8000, 15_000, 15_000]) {
      const readsBefore = playersReads.length;
      await fail(latestRead());
      await wait(delay - 1);
      expect(playersReads).toHaveLength(readsBefore);
      await wait(1);
      expect(playersReads).toHaveLength(readsBefore + 1);
    }
  });

  it('drops the pending retry when the season changes', async () => {
    await openRoom([scoredPlayer('initial')]);
    await press('2024');
    await fail(latestRead());
    await press('2025');

    await wait(60_000);

    expect(readsFor('2024')).toHaveLength(1);
    expect(readsFor('2025')).toHaveLength(1);
    await answer(latestRead(), ['pool-2025']);
    expect(shownPlayers()).toBe('pool-2025');
  });

  it('does not retry an older season that fails after the season changed', async () => {
    await openRoom([scoredPlayer('initial')]);
    await press('2024');
    await press('2025');
    await fail(readsFor('2024')[0]!);

    await wait(60_000);

    expect(readsFor('2024')).toHaveLength(1);
    expect(readsFor('2025')).toHaveLength(1);
  });

  it('does not read the season twice when the room refreshes during the wait', async () => {
    await openRoom([scoredPlayer('initial')]);
    await press('2024');
    await fail(latestRead());

    await press('Refresh');
    expect(readsFor('2024')).toHaveLength(1);

    await wait(1000);
    expect(readsFor('2024')).toHaveLength(2);
  });

  it('does not retry after the room closes', async () => {
    const view = await openRoom([scoredPlayer('initial')]);
    await press('2024');
    await fail(latestRead());
    view.unmount();

    await wait(60_000);

    expect(readsFor('2024')).toHaveLength(1);
  });
});
