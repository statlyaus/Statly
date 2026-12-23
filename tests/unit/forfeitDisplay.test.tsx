import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CategoryTotalsRow } from '@/components/league/matchups/MatchupDetailCards';
import {
  matchupResultLine,
  type MatchupCategoryRow,
  type MatchupModel,
} from '@/components/league/matchups/matchupTypes';
import {
  parseMatchup,
  resultLine,
  toBoxScore,
} from '@/components/league/overview/overviewSnapshot';

const matchup = (forfeit: 'home' | 'away' | 'both') =>
  ({
    id: 'm',
    status: 'FINAL',
    homeMember: { teamName: 'Alpha' },
    awayMember: { teamName: 'Bravo' },
    homeCategoryWins: forfeit === 'away' ? 2 : 0,
    awayCategoryWins: forfeit === 'home' ? 2 : 0,
    drawnCategories: 0,
    forfeit,
  }) as unknown as MatchupModel;

describe('a forfeited matchup on the screens', () => {
  it.each([
    ['away', 'Won by forfeit: Bravo had no players, so Alpha won every category'],
    ['home', 'Won by forfeit: Alpha had no players, so Bravo won every category'],
    ['both', 'Both teams lost by forfeit: neither had any players'],
  ] as const)('the matchup page explains a forfeit by %s', (forfeit, line) => {
    expect(matchupResultLine(matchup(forfeit))).toBe(line);
  });

  it('the league overview reads the forfeit from the viewer’s side', () => {
    const parsed = (forfeit: string) =>
      parseMatchup({
        ...matchup('both'),
        forfeit,
        categoryRows: [
          { category: 'goals', homeValue: null, awayValue: null, winner: 'draw', forfeit },
        ],
      })!;

    expect(resultLine(parsed('away'), false)).toBe('You won by forfeit');
    expect(resultLine(parsed('away'), true)).toBe('You lost by forfeit: your team had no players');
    expect(resultLine(parsed('both'), true)).toBe('Both teams lost by forfeit');
    expect(toBoxScore(parsed('both'), false).map((row) => row.result)).toEqual(['lost']);
    expect(parsed('nonsense').forfeit).toBeUndefined();
  });

  it('a double forfeit marks every category lost for both teams', () => {
    const row = {
      category: 'goals',
      label: 'Goals',
      homeValue: null,
      awayValue: null,
      winner: 'draw',
    } as unknown as MatchupCategoryRow;
    render(
      <table>
        <tbody>
          {(['home', 'away'] as const).map((side) => (
            <CategoryTotalsRow
              key={side}
              side={side}
              categoryRows={[row]}
              score={0}
              started
              bothForfeited
            />
          ))}
        </tbody>
      </table>
    );

    expect(screen.getAllByText('Goals lost')).toHaveLength(2);
    expect(screen.queryByText('Goals drawn')).not.toBeInTheDocument();
  });
});
