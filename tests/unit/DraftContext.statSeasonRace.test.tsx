import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchApi } = vi.hoisted(() => ({ fetchApi: vi.fn() }));

vi.mock('@/contexts/SocketContext', () => ({
  useSocket: () => null,
  useSocketReconnectExhausted: () => false,
}));

vi.mock('@/lib/api', () => ({ fetchApi }));

import { DraftProvider, useDraft } from '@/contexts/DraftContext';

const DRAFT = {
  id: 'draft-1',
  name: 'Live Draft',
  leagueId: 'league-1',
  status: 'LIVE',
  currentPick: 1,
  totalPicks: 4,
  round: 1,
  direction: 'FORWARD',
};

// A scored player skips the catalogue hydrate on load, so only a season change reads players.
const scoredPlayer = (id: string) => ({
  id,
  name: id,
  position: 'MID',
  club: 'Sydney',
  isAvailable: true,
  statlyZScore: 0,
});

const INITIAL_SNAPSHOT = {
  draft: DRAFT as any,
  participants: [],
  availablePlayers: [scoredPlayer('initial')],
  picks: [],
  ts: 1,
};

type PlayersRead = { season: number; resolve: (value: unknown) => void };

/** Every players read the room has made, in order. Each stays pending until a test answers it. */
let playersReads: PlayersRead[];

const readsFor = (season: number) => playersReads.filter((read) => read.season === season);

async function answer(read: PlayersRead | undefined, playerId: string, hasMore: boolean) {
  if (!read) throw new Error(`No pending players read for ${playerId}`);
  await act(async () => {
    read.resolve({
      success: true,
      data: {
        players: [scoredPlayer(playerId)],
        statSeason: read.season,
        statSeasons: [2024, 2025],
        pagination: { hasMore },
      },
    });
  });
}

function Probe() {
  const draft = useDraft();
  return (
    <div>
      <div data-testid="season">{draft.statSeason ?? 'none'}</div>
      <div data-testid="players">{draft.availablePlayers.map((player) => player.id).join(',')}</div>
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

async function press(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
}

function expectRoomToShow(season: string, players: string) {
  expect(screen.getByTestId('season')).toHaveTextContent(season);
  expect(screen.getByTestId('players').textContent).toBe(players);
}

describe('DraftProvider stat season changes', () => {
  beforeEach(() => {
    playersReads = [];
    fetchApi.mockReset();
    fetchApi.mockImplementation((endpoint: string) => {
      const url = new URL(endpoint, 'https://statly.test/');
      if (url.pathname === '/drafts/draft-1/players') {
        return new Promise((resolve) => {
          playersReads.push({ season: Number(url.searchParams.get('statSeason')), resolve });
        });
      }
      return Promise.resolve({ success: true, data: DRAFT });
    });
    render(
      <DraftProvider draftId="draft-1" userId="user-1" initialSnapshot={INITIAL_SNAPSHOT}>
        <Probe />
      </DraftProvider>
    );
  });

  it('keeps the newer season when the older season answers its first page last', async () => {
    await press('2024');
    await press('2025');
    await answer(readsFor(2025)[0], 'pool-2025', false);
    expectRoomToShow('2025', 'pool-2025');

    // More pages to come, so only the first-page update can replace the room here.
    await answer(readsFor(2024)[0], 'first-2024', true);

    expectRoomToShow('2025', 'pool-2025');
  });

  it('keeps the newer season when the older season answers its full pool last', async () => {
    await press('2024');
    await answer(readsFor(2024)[0], 'first-2024', true);
    await press('2025');
    await answer(readsFor(2025)[0], 'pool-2025', false);
    expectRoomToShow('2025', 'pool-2025');

    await answer(readsFor(2024)[1], 'pool-2024', false);

    expectRoomToShow('2025', 'pool-2025');
  });

  it('does not read the newer season twice when the older one finishes first', async () => {
    await press('2024');
    await press('2025');
    await answer(readsFor(2024)[0], 'pool-2024', false);
    expectRoomToShow('2025', '');

    await press('Refresh');

    expect(readsFor(2025)).toHaveLength(1);
    await answer(readsFor(2025)[0], 'pool-2025', false);
    expectRoomToShow('2025', 'pool-2025');
  });
});
