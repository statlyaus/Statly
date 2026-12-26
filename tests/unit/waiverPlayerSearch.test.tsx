import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LeagueWaiversContainer from '@/components/waivers/LeagueWaiversContainer';
import { useLeagueWaivers } from '@/components/waivers/useLeagueWaivers';

const mocks = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'user-1' }, loading: false }),
}));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));

type Answer = { ok: boolean; status: number; json: () => Promise<unknown> };

const players = (...names: string[]): Answer => ({
  ok: true,
  status: 200,
  json: async () => ({
    claims: [],
    activity: [],
    availablePlayers: names.map((name) => ({ id: name, name, team: 'COL', position: 'MID' })),
    nextPlayersCursor: null,
  }),
});
const refused: Answer = { ok: false, status: 500, json: async () => ({}) };

/** Requests in the order they were sent; the test settles each one when it chooses. */
let requests: Array<{
  search: string;
  position: string;
  sort: string;
  signal?: AbortSignal;
  answer: (value: Answer) => void;
}>;

async function settle(index: number, value: Answer) {
  await act(async () => {
    requests[index].answer(value);
  });
}

async function type(term: string) {
  const sent = requests.length;
  fireEvent.change(screen.getByLabelText('Search players'), { target: { value: term } });
  await waitFor(() => expect(requests).toHaveLength(sent + 1));
}

describe('waiver player search', () => {
  beforeEach(() => {
    requests = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Ignores the abort signal on purpose: an answer already on its way still arrives.
    mocks.authenticatedFetch.mockImplementation(
      (url: string, init?: RequestInit) =>
        new Promise<Answer>((resolve) => {
          const { searchParams } = new URL(url, 'http://localhost');
          requests.push({
            search: searchParams.get('playersSearch') ?? '',
            position: searchParams.get('playersPosition') ?? '',
            sort: searchParams.get('playersSort') ?? '',
            signal: init?.signal ?? undefined,
            answer: resolve,
          });
        })
    );
  });
  afterEach(() => vi.restoreAllMocks());

  async function renderLoaded() {
    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);
    await waitFor(() => expect(requests).toHaveLength(1));
    await settle(0, players('Nick Daicos'));
  }

  it('says a failed search failed, and searches again on request', async () => {
    await renderLoaded();
    await type('serong');
    expect(screen.getByText('Searching free agents')).toBeInTheDocument();
    expect(screen.queryByText('No free agents match your search')).not.toBeInTheDocument();

    await settle(1, refused);
    expect(screen.getByRole('alert')).toHaveTextContent('The list did not finish updating');
    expect(screen.queryByText('No free agents match your search')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(requests).toHaveLength(3));
    expect(requests[2].search).toBe('serong');
    await settle(2, players('Caleb Serong'));
    expect(screen.getAllByText('Caleb Serong').length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('still says nobody matches when the search worked and found nobody', async () => {
    await renderLoaded();
    await type('zzz');
    await settle(1, players());

    expect(screen.getByText('No free agents match your search')).toBeInTheDocument();
  });

  it('cancels a search the box has moved on from and ignores its late answer', async () => {
    await renderLoaded();
    await type('ser');
    await type('serong');
    expect(requests[1].signal?.aborted).toBe(true);

    await settle(2, players('Caleb Serong'));
    await settle(1, players('Serong Lookalike'));
    expect(screen.getAllByText('Caleb Serong').length).toBeGreaterThan(0);
    expect(screen.queryByText('Serong Lookalike')).not.toBeInTheDocument();
  });

  it('ignores the failure of a search the box has moved on from', async () => {
    await renderLoaded();
    await type('ser');
    await type('serong');
    await settle(1, refused);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks the server for the position and order chosen, not only the loaded rows', async () => {
    await renderLoaded();
    fireEvent.change(screen.getByLabelText('Position'), { target: { value: 'MID' } });
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]).toMatchObject({ position: 'MID', sort: '' });
    await settle(1, players('Zach Merrett'));
    expect(screen.getAllByText('Zach Merrett').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'club' } });
    await waitFor(() => expect(requests).toHaveLength(3));
    expect(requests[2]).toMatchObject({ position: 'MID', sort: 'club' });
  });

  it('asks again when the filter was cleared while the refresh after an add was running', async () => {
    const { result } = renderHook(() =>
      useLeagueWaivers({ leagueId: 'league-1', membersIndex: {} }, 'user-1')
    );
    await waitFor(() => expect(requests).toHaveLength(1));
    await settle(0, players('Nick Daicos'));

    act(() => result.current.setPlayersQuery('playersPosition=MID'));
    act(() => {
      void result.current.handleAddFreeAgent({ playerId: 'p1', playerName: 'Free Player' });
    });
    await settle(1, { ok: true, status: 200, json: async () => ({ success: true }) });
    await waitFor(() => expect(requests).toHaveLength(3));
    expect(requests[2].position).toBe('MID');
    act(() => result.current.setPlayersQuery(''));
    await settle(2, players('Zach Merrett'));

    await waitFor(() => expect(requests).toHaveLength(4));
    expect(requests[3].position).toBe('');
    await settle(3, players('Nick Daicos', 'Zach Merrett'));
    expect(result.current.availablePlayers).toHaveLength(2);
    expect(result.current.playersSearchStatus).toBe('idle');
  });

  it('keeps the search result when the slower first page arrives after it', async () => {
    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);
    await waitFor(() => expect(requests).toHaveLength(1));
    await type('serong');
    await settle(1, players('Caleb Serong'));
    await settle(0, players('Nick Daicos'));

    expect(screen.getAllByText('Caleb Serong').length).toBeGreaterThan(0);
  });
});
