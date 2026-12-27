import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PracticeDraftWorkspace from '@/components/draft/PracticeDraftWorkspace';
import type { PracticeDraftPlayer } from '@/lib/draft/practiceDraftEngine';

// Each of the table's 80 rows draws its club square once; the room header draws a few of its own.
const clubSquare = vi.hoisted(() => vi.fn(() => null));
vi.mock('@/components/ui/ClubSquare', () => ({ ClubSquare: clubSquare }));

const POSITIONS = ['DEF', 'MID', 'RUC', 'FWD'];
const players = Array.from({ length: 200 }, (_, index) => ({
  id: `p${index}`,
  name: `Player ${index}`,
  club: index % 2 ? 'Geelong' : 'Carlton',
  position: POSITIONS[index % POSITIONS.length],
  rank: index + 1,
  overall: 200 - index,
  games: 20,
})) satisfies PracticeDraftPlayer[];

const poolTable = () => screen.getByRole('table');
const poolRow = (name: string) =>
  within(poolTable()).getByRole('button', { name }).closest('tr') as HTMLElement;

describe('practice draft player pool', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('sits out clock ticks but follows filters, the queue and picks', () => {
    render(<PracticeDraftWorkspace players={players} statsSeason={2026} />);
    // First pick, so the user's clock runs from the start.
    fireEvent.change(screen.getByLabelText('Your draft position'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start practice draft' }));
    expect(screen.getByText('60s')).toBeInTheDocument();

    clubSquare.mockClear();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText('59s')).toBeInTheDocument();
    expect(clubSquare.mock.calls.length).toBeLessThan(80);

    fireEvent.click(within(poolRow('Player 5')).getByRole('button', { name: '+Q' }));
    expect(within(poolRow('Player 5')).getByRole('button', { name: 'Queued' })).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Player 19' } });
    expect(within(poolTable()).queryByText('Player 5')).not.toBeInTheDocument();
    expect(within(poolTable()).getByText('Player 190')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });

    const draftButton = (name: string) =>
      within(poolRow(name)).getByRole('button', { name: 'Draft' });
    expect(draftButton('Player 5')).toBeEnabled();
    fireEvent.click(draftButton('Player 0'));
    expect(within(poolTable()).queryByText('Player 0')).not.toBeInTheDocument();
    expect(draftButton('Player 5')).toBeDisabled();
  });

  it('marks a position full once the squad has no room for it', () => {
    render(<PracticeDraftWorkspace players={players} statsSeason={2026} />);
    fireEvent.change(screen.getByLabelText('Your draft position'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Quick mock/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Start practice draft' }));

    // One ruck spot and one bench spot: the second ruck fills the last place a ruck can go.
    const ruck = () => within(poolTable()).getAllByText('RUC')[0].closest('tr') as HTMLElement;
    for (let pick = 0; pick < 2; pick += 1) {
      const simulate = screen.queryByRole('button', { name: 'Sim to my pick' });
      if (simulate) fireEvent.click(simulate);
      fireEvent.click(within(ruck()).getByRole('button', { name: 'Draft' }));
    }

    expect(within(ruck()).getByRole('button', { name: 'No spot' })).toBeDisabled();
  });
});
