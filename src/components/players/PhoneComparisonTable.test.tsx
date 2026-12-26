import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PlayerComparisonBar,
  PlayerComparisonDrawer,
} from '@/components/draft/PlayerComparisonDrawer';
import type { ProjectedResearchPlayer } from '@/components/draft/playerResearchModel';

import { phonePlayerName } from './PhoneComparisonTable';

const player = (id: string, name: string, goals: number): ProjectedResearchPlayer => ({
  id,
  name,
  club: 'Collingwood',
  position: 'MID',
  isAvailable: true,
  gamesPlayed: 10,
  statsSeason: 2026,
  stats: { goals, tackles: 4 },
  seasonTotals: { goals: goals * 10, tackles: 40 },
  statlyZScore: goals,
  statlyZBreakdown: [],
  statlyZMissingCategories: [],
});
const pool = [
  { ...player('a', 'Nick Daicos', 3), adp: 2, rosteredPct: 99, timeOnGroundPct: 88.4 },
  player('b', 'Josh Daicos', 2),
  player('c', 'Max King', 1),
  player('d', 'Marcus Bontempelli', 0.5),
];

function openDrawer(count: number) {
  const onRemovePlayer = vi.fn();
  const onToggleWatchlist = vi.fn();
  render(
    <PlayerComparisonDrawer
      isOpen
      players={pool.slice(0, count)}
      onClose={() => {}}
      onRemovePlayer={onRemovePlayer}
      onClearAll={() => {}}
      visibleCategories={['goals', 'tackles']}
      puntedCategories={['tackles']}
      watchedIds={new Set()}
      queuedIds={new Set()}
      onToggleWatchlist={onToggleWatchlist}
    />
  );
  return { onRemovePlayer, onToggleWatchlist };
}

describe('player comparison on a phone', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('puts two players either side of each stat', () => {
    const { onRemovePlayer, onToggleWatchlist } = openDrawer(2);
    const cells = (name: string) =>
      [...screen.getByRole('row', { name: new RegExp(name) }).children].map((c) => c.textContent);

    expect(cells('Goals')).toEqual(['3.0Lead', 'Goals', '2.0']);
    expect(cells('Category wins')).toEqual(['1 of 1', 'Category wins', '0 of 1']);
    expect(cells('Games played')).toEqual(['1088.4% TOG', 'Games played', '10']);
    expect(cells('Consensus ADP')).toEqual(['299% owned', 'Consensus ADP', '—']);
    expect(cells('Positional VORP')[0]).toContain('Top VORP');
    expect(screen.getByRole('rowheader', { name: 'Tackles' })).toHaveClass('line-through');

    const players = within(screen.getByRole('list', { name: 'Compared players' }));
    fireEvent.click(players.getByRole('button', { name: 'Watch Josh Daicos' }));
    expect(onToggleWatchlist).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
    fireEvent.click(players.getByRole('button', { name: 'Remove Nick Daicos from comparison' }));
    expect(onRemovePlayer).toHaveBeenCalledWith('a');
  });

  it('gives four players equal columns under the name of each stat', () => {
    openDrawer(4);

    expect(screen.getAllByRole('columnheader')).toHaveLength(4);
    const goals = screen.getByRole('rowheader', { name: 'Goals' });
    expect(goals).toHaveAttribute('colspan', '4');
    const values = within(goals.closest('tbody') as HTMLElement).getAllByRole('cell');
    expect(values.map((cell) => cell.textContent)).toEqual(['3.0Lead', '2.0', '1.0', '0.5']);
  });

  it('keeps the full name on each pinned player it shortens', () => {
    render(
      <PlayerComparisonBar
        players={pool}
        onOpenComparison={() => {}}
        onRemovePlayer={() => {}}
        onClearAll={() => {}}
      />
    );
    expect(
      screen.getByRole('button', { name: 'Marcus Bontempelli, remove from comparison' })
    ).toHaveTextContent('Bontempelli');
    expect(screen.getByText('4 of 4 pinned')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Compare 4 players' })).toBeEnabled();
  });

  it('tells players with the same surname apart', () => {
    const names = pool.map(({ name }) => name);
    expect(names.map((name) => phonePlayerName(name, names))).toEqual([
      'N Daicos',
      'J Daicos',
      'King',
      'Bontempelli',
    ]);
  });
});
