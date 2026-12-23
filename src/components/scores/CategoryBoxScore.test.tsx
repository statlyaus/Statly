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
