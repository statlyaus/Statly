import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import WaiverFAABSystem from './WaiverFAABSystem';

const players = Array.from({ length: 60 }, (_, index) => ({
  id: `player-${index}`,
  name: `Player ${String(index).padStart(2, '0')}`,
  team: 'COL',
  position: index % 2 ? 'MID' : 'RUC',
  gamesPlayed: 10,
  statlyZScore: 10 - index / 10,
  stats: { goals: 0.9, tackles: index / 10 },
}));

const onLoadMorePlayers = vi.fn();

const renderWaivers = () =>
  render(
    <WaiverFAABSystem
      budget={{ currentBalance: 75, totalBudget: 100 }}
      playerPool={{
        availablePlayers: players,
        selectedCategories: ['goals', 'tackles'],
        hasMorePlayers: true,
        matchingTotal: 268,
        onLoadMorePlayers,
      }}
      actions={{ onSubmitClaim: vi.fn() }}
    />
  );

const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(2);

describe('waiver list on a phone', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows 25 at a time, then loads more, and starts again when the list changes', () => {
    renderWaivers();

    expect(rows()).toHaveLength(25);
    expect(screen.getByText('Showing 25 of 268 free agents')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more free agents' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Show 25 more players' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show 10 more players' }));
    expect(rows()).toHaveLength(60);
    fireEvent.click(screen.getByRole('button', { name: 'Load more free agents' }));
    expect(onLoadMorePlayers).toHaveBeenCalledOnce();

    fireEvent.change(screen.getByLabelText('Position'), { target: { value: 'MID' } });
    expect(rows()).toHaveLength(25);
  });

  it('keeps a claim being filled in on screen when the list is cut back', () => {
    renderWaivers();
    fireEvent.click(screen.getByRole('button', { name: 'Show 25 more players' }));
    fireEvent.click(screen.getByRole('button', { name: 'Claim Player 40' }));

    fireEvent.change(screen.getByLabelText('Position'), { target: { value: 'RUC' } });
    fireEvent.change(screen.getByLabelText('Position'), { target: { value: 'ALL' } });

    expect(rows()).toHaveLength(26);
    expect(screen.getByRole('button', { name: 'Submit claim for Player 40' })).toBeInTheDocument();
  });

  it('lets phone coaches sort by a league category and resets pagination to 25 rows', () => {
    renderWaivers();
    expect(screen.getByRole('option', { name: 'Tackles' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show 25 more players' }));
    expect(rows()).toHaveLength(50);

    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'category:tackles' } });
    expect(rows()).toHaveLength(25);
    // Highest tackles is Player 59 (5.9) vs Player 00 (0.0).
    expect(within(rows()[0]).getByRole('link')).toHaveTextContent('Player 59');
  });
});
