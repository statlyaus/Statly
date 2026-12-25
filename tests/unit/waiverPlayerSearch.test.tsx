import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LeagueWaiversContainer from '@/components/waivers/LeagueWaiversContainer';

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
let requests: Array<{ search: string; signal?: AbortSignal; answer: (value: Answer) => void }>;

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
          requests.push({
            search: new URL(url).searchParams.get('playersSearch') ?? '',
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
    expect(screen.getByRole('alert')).toHaveTextContent('Your search did not finish');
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

  it('keeps the search result when the slower first page arrives after it', async () => {
    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);
    await waitFor(() => expect(requests).toHaveLength(1));
    await type('serong');
    await settle(1, players('Caleb Serong'));
    await settle(0, players('Nick Daicos'));

    expect(screen.getAllByText('Caleb Serong').length).toBeGreaterThan(0);
  });
});
