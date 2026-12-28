import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlayerMatchRecord } from '@/server/players/playerMatchesReadModel';

const fetchApi = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({ fetchApi }));
vi.mock('@/components/players/PlayerChart', () => ({ default: () => null }));
vi.mock('@/components/players/PlayerLeagueAvailabilityPanel', () => ({
  PlayerLeagueAvailabilityPanel: () => null,
}));
vi.mock('@/components/league/LeagueSocialDiscussButton', () => ({
  LeagueSocialDiscussButton: () => null,
}));

import { PlayerDetail } from '@/components/players/PlayerDetail';

const player = { id: 'nick-daicos', name: 'Nick Daicos', team: 'Collingwood', games: 2 };

/** One row as `GET /api/players/[id]/matches` sends it. */
function matchRecord(overrides: Partial<PlayerMatchRecord>): PlayerMatchRecord {
  return {
    round: 1,
    opposition: 'Carlton',
    opponent: 'Carlton',
    fantasyScore: 90,
    statlyZScore: 1.25,
    totalValue: 1.25,
    categoryZScores: { goals: 0.4 },
    togPct: 82,
    stats: { goals: 1, disposals: 30, inside_50s: 5, rebound_50s: 2, hitouts: 0 },
    season: 2026,
    // 9:30 am on Friday 13 March in Melbourne, still Thursday in UTC.
    matchDate: '2026-03-12T22:30:00.000Z',
    venue: 'MCG',
    team: 'Collingwood',
    ...overrides,
  };
}

const matches = [
  matchRecord({ round: 2, opponent: 'Geelong', opposition: 'Geelong' }),
  matchRecord({ round: 1, stats: { goals: 4, disposals: 20 } }),
];

const answer = (data: PlayerMatchRecord[]) => ({ success: true, data });

describe('PlayerDetail match history', () => {
  beforeEach(() => {
    fetchApi.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('reports a failed load once and loads the matches on Try again', async () => {
    fetchApi.mockRejectedValueOnce(new Error('500')).mockResolvedValueOnce(answer(matches));
    render(<PlayerDetail player={player} />);

    await screen.findAllByText('Failed to load match history.');
    expect(screen.getAllByRole('alert')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('table', { name: /match logs table/ })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Refresh asks for the matches again without reloading the page', async () => {
    fetchApi
      .mockResolvedValueOnce(answer(matches))
      .mockResolvedValueOnce(answer([matchRecord({ round: 3, opponent: 'Sydney' }), ...matches]));
    render(<PlayerDetail player={player} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText('3 matches')).toBeTruthy();
  });

  it('cancels the request when the page closes', async () => {
    fetchApi.mockReturnValue(new Promise(() => undefined));
    const { unmount } = render(<PlayerDetail player={player} />);
    await waitFor(() => expect(fetchApi).toHaveBeenCalled());

    const { signal } = (fetchApi.mock.calls[0][1] ?? {}) as { signal?: AbortSignal };
    act(() => unmount());

    expect(signal?.aborted).toBe(true);
  });

  it('names the sorted column in the sort menu and the caption', async () => {
    fetchApi.mockResolvedValue(answer(matches));
    render(<PlayerDetail player={player} />);
    const table = await screen.findByRole('table', { name: /match logs table/ });

    fireEvent.click(within(table).getByRole('button', { name: /^Goals/ }));

    expect(screen.getByRole('combobox', { name: 'Sort match logs' })).toHaveDisplayValue(
      'Sort by Goals'
    );
    expect(screen.getByText('Sorted by Goals high to low.')).toBeTruthy();
    // Round 1 has the four goals.
    expect(within(table).getAllByRole('button', { name: /^View/ })[0]).toHaveAccessibleName(
      /round 1/
    );
  });

  it('gives every sortable column its own entry in the sort menu', async () => {
    fetchApi.mockResolvedValue(answer(matches));
    render(<PlayerDetail player={player} />);
    const table = await screen.findByRole('table', { name: /match logs table/ });

    for (const [button, label] of [
      [/^I50/, 'Inside 50s'],
      [/^R50/, 'Rebound 50s'],
      [/^HO/, 'Hit-outs'],
    ] as const) {
      fireEvent.click(within(table).getByRole('button', { name: button }));
      expect(screen.getByText(`Sorted by ${label} high to low.`)).toBeTruthy();
    }
  });

  it('shows the match date as a Melbourne day in the match details', async () => {
    fetchApi.mockResolvedValue(answer(matches));
    render(<PlayerDetail player={player} />);

    fireEvent.click(await screen.findByRole('button', { name: /^View 2026 round 2/ }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Date: Friday 13 March 2026')).toBeTruthy();
    expect(within(dialog).queryByText('Result')).toBeNull();
  });

  it('offers only filters the match data can answer', async () => {
    fetchApi.mockResolvedValue(
      answer([...matches, matchRecord({ round: 3, statlyZScore: null, totalValue: null })])
    );
    render(<PlayerDetail player={player} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Filters' }));
    expect(screen.queryByLabelText('Result')).toBeNull();

    const scored = screen.getByRole('button', { name: /^Scored/ });
    expect(scored).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(scored);
    expect(scored).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('2 matches')).toBeTruthy();
  });
});
