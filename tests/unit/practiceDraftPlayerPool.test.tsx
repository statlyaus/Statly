import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PracticeDraftWorkspace from '@/components/draft/PracticeDraftWorkspace';
import type { PracticeDraftPlayer } from '@/lib/draft/practiceDraftEngine';

// Each of the table's 80 rows draws its club jumper once; the room header draws a few of its own.
const sketchClub = vi.hoisted(() => vi.fn(() => null));
vi.mock('@/components/ui/SketchClub', () => ({ SketchClub: sketchClub }));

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

    sketchClub.mockClear();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText('59s')).toBeInTheDocument();
    expect(sketchClub.mock.calls.length).toBeLessThan(80);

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

  it('clears every filter at once and keeps the sort', () => {
    render(<PracticeDraftWorkspace players={players} statsSeason={2026} />);
    fireEvent.change(screen.getByLabelText('Your draft position'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start practice draft' }));
    const clear = () => screen.queryByRole('button', { name: 'Clear filters' });
    const count = () => screen.getByText(/^(\d+ of )?\d+ players$/);
    expect(clear()).not.toBeInTheDocument();
    expect(count()).toHaveTextContent('200 players');

    fireEvent.click(screen.getByRole('button', { name: 'G' }));
    fireEvent.click(screen.getByRole('button', { name: 'RUC' }));
    fireEvent.change(screen.getByLabelText('Filter by AFL club'), { target: { value: 'Carlton' } });
    fireEvent.click(screen.getByLabelText('Ranked only'));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Player 2' } });
    expect(count()).toHaveTextContent('3 of 200 players');

    fireEvent.click(clear()!);
    expect(count()).toHaveTextContent('200 players');
    expect(count()).toHaveFocus();
    expect(clear()).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'ALL' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Filter by AFL club')).toHaveValue('ALL');
    expect(screen.getByLabelText('Ranked only')).not.toBeChecked();
    expect(screen.getByRole('columnheader', { name: 'G' })).toHaveAttribute('aria-sort');
  });

  it('offers the way back when no player matches', () => {
    render(<PracticeDraftWorkspace players={players} statsSeason={2026} />);
    fireEvent.change(screen.getByLabelText('Your draft position'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start practice draft' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nobody' } });
    expect(screen.getByText('No players match your filters.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(poolRow('Player 50')).toBeInTheDocument();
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

  describe('sorting', () => {
    const rated = (name: string, rank: number, overall: number | null, goals?: number) => ({
      id: name,
      name,
      club: 'Carlton',
      position: 'MID',
      rank,
      overall,
      games: 20,
      ...(goals === undefined ? {} : { perGame: { goals } as PracticeDraftPlayer['perGame'] }),
    });
    const pool: PracticeDraftPlayer[] = [
      rated('Ash', 1, 9, 1),
      rated('Bo', 2, 5),
      rated('Cam', 3, -2, 3),
      rated('Dee', 4, null, 2),
    ];

    const header = (name: string) => screen.getByRole('columnheader', { name });
    const press = (name: string) =>
      fireEvent.click(within(header(name)).getByRole('button', { name }));
    const order = () =>
      within(poolTable())
        .getAllByRole('row')
        .slice(1)
        .map((row) => pool.find(({ name }) => within(row).queryByText(name))?.name);
    const sorted = () =>
      screen
        .getAllByRole('columnheader')
        .filter((cell) => cell.hasAttribute('aria-sort'))
        .map((cell) => [cell.textContent, cell.getAttribute('aria-sort')]);
    const start = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Start practice draft' }));

    const reset = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reset draft' })));
    };

    beforeEach(() => {
      render(<PracticeDraftWorkspace players={pool} statsSeason={2026} />);
      fireEvent.change(screen.getByLabelText('Your draft position'), { target: { value: '1' } });
      start();
    });

    it('marks every heading as a column and only the sorted one as sorted', () => {
      for (const cell of screen.getAllByRole('columnheader')) {
        expect(cell).toHaveAttribute('scope', 'col');
      }
      expect(sorted()).toEqual([['9-Cat Z▼', 'descending']]);
    });

    it('reverses on a second press and keeps players with no value last both ways', () => {
      expect(order()).toEqual(['Ash', 'Bo', 'Cam', 'Dee']);
      press('9-Cat Z');
      expect(order()).toEqual(['Cam', 'Bo', 'Ash', 'Dee']);
      expect(sorted()).toEqual([['9-Cat Z▲', 'ascending']]);

      press('GLS');
      expect(order()).toEqual(['Cam', 'Dee', 'Ash', 'Bo']);
      expect(sorted()).toEqual([['GLS▼', 'descending']]);
      press('GLS');
      expect(order()).toEqual(['Ash', 'Dee', 'Cam', 'Bo']);
      press('GLS');
      expect(order()).toEqual(['Cam', 'Dee', 'Ash', 'Bo']);
    });

    it('starts the next draft best first after a reset', async () => {
      press('9-Cat Z');
      await reset();
      start();
      expect(order()).toEqual(['Ash', 'Bo', 'Cam', 'Dee']);
      expect(sorted()).toEqual([['9-Cat Z▼', 'descending']]);
    });

    it('starts the next draft with every player showing', async () => {
      fireEvent.click(screen.getByLabelText('Ranked only'));
      expect(order()).toEqual(['Ash', 'Bo', 'Cam']);
      await reset();
      start();
      expect(order()).toEqual(['Ash', 'Bo', 'Cam', 'Dee']);
    });

    it('never reverses your own cheat sheet', () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Cam to cheat sheet' }));
      fireEvent.click(screen.getByRole('button', { name: 'Save Bo to cheat sheet' }));
      fireEvent.click(screen.getByRole('button', { name: /^My Sheet/ }));
      expect(order()).toEqual(['Cam', 'Bo', 'Ash', 'Dee']);
      expect(sorted()).toEqual([]);

      press('9-Cat Z');
      expect(order()).toEqual(['Cam', 'Bo', 'Ash', 'Dee']);
      fireEvent.click(screen.getByRole('button', { name: /^My Sheet/ }));
      expect(order()).toEqual(['Ash', 'Bo', 'Cam', 'Dee']);
    });
  });
});
