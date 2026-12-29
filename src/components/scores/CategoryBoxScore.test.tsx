import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CategoryBoxScore, type BoxScoreCategory } from './MatchupScore';

const lostGoals: BoxScoreCategory = {
  key: 'goals',
  label: 'Goals',
  shortLabel: 'G',
  result: 'lost',
  yourValue: 0,
  opponentValue: 0,
};

const opponentRow = () => within(screen.getByRole('table')).getByRole('row', { name: /^Opp/ });

describe('CategoryBoxScore', () => {
  it('can be reached and scrolled from the keyboard', () => {
    render(<CategoryBoxScore caption="Round 1" categories={[lostGoals]} />);

    expect(screen.getByRole('group', { name: 'Round 1' })).toHaveAttribute('tabindex', '0');
  });

  it('widens the table only when a number is too long for a phone column', () => {
    const { rerender } = render(
      <CategoryBoxScore caption="Round 1" categories={[{ ...lostGoals, yourValue: 100 }]} />
    );
    expect(screen.getByRole('table')).toHaveStyle({ minWidth: '20rem' });

    rerender(
      <CategoryBoxScore caption="Round 1" categories={[{ ...lostGoals, yourValue: 131.7 }]} />
    );
    expect(screen.getByRole('table').style.minWidth).toContain('5ch');
  });

  it('names the opponent as the winner of a category you lost', () => {
    render(<CategoryBoxScore caption="Round 1" categories={[lostGoals]} />);

    expect(within(opponentRow()).getByText(/won Goals/)).toBeInTheDocument();
  });

  it('names no winner when both teams forfeited, because both lost every category', () => {
    render(<CategoryBoxScore caption="Round 1" categories={[lostGoals]} bothForfeited />);

    expect(screen.queryByText(/won Goals/)).not.toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText(/lost/)).toBeInTheDocument();
  });
});
