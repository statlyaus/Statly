import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { SeasonChampion } from '@/server/leagues/seasonChampion';

import { StandingsFinalsBracket } from './StandingsFinalsBracket';
import type { StandingsData } from './standingsFormat';

function renderGrandFinal(champion: SeasonChampion | null, winnerMemberId: string | null = null) {
  const data = {
    teams: [],
    finalsTeams: 4,
    completedRounds: [1],
    liveRound: null,
    champion,
    finalsMatchups: [
      {
        id: 'gf',
        round: 12,
        bracketKey: 'GF',
        status: 'FINAL',
        homeMemberId: 'fourth',
        awayMemberId: 'second',
        homeTeamName: 'Fourth FC',
        awayTeamName: 'Second United',
        homeCategoryWins: winnerMemberId ? 5 : 4,
        awayCategoryWins: 4,
        drawnCategories: winnerMemberId ? 0 : 1,
        winnerMemberId,
      },
    ],
  } as unknown as StandingsData;
  render(<StandingsFinalsBracket data={data} leagueId="league-1" />);
}

describe('StandingsFinalsBracket', () => {
  it('calls the bracket projected, with no links, while the finals fixture has no teams', () => {
    const data = {
      teams: [{ memberId: 'me', teamName: 'My FC', rank: 1, wins: 2, losses: 0, draws: 0 }],
      viewerMemberId: 'me',
      finalsTeams: 4,
      completedRounds: [1],
      liveRound: null,
      finalsMatchups: ['SF_1_V_4', 'SF_2_V_3', 'GF'].map((bracketKey) => ({
        id: bracketKey,
        round: 11,
        bracketKey,
        status: 'SCHEDULED',
        homeMemberId: null,
        awayMemberId: null,
        winnerMemberId: null,
      })),
    } as unknown as StandingsData;
    render(<StandingsFinalsBracket data={data} leagueId="league-1" />);

    expect(screen.getByRole('heading', { name: 'Projected finals' })).toBeInTheDocument();
    expect(screen.getByText('My FC')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('puts your team on sun among the projected qualifiers', () => {
    const data = {
      teams: [
        { memberId: 'me', teamName: 'My FC', rank: 1, wins: 2, losses: 0, draws: 0 },
        { memberId: 'them', teamName: 'Their FC', rank: 2, wins: 0, losses: 2, draws: 0 },
      ],
      viewerMemberId: 'me',
      finalsTeams: 2,
      completedRounds: [1],
      liveRound: null,
      finalsMatchups: [],
      regularSeasonRounds: 10,
    } as unknown as StandingsData;
    render(<StandingsFinalsBracket data={data} leagueId="league-1" />);

    expect(screen.getByText('My FC').parentElement).toHaveClass('ground-sun');
    expect(screen.getByText('Their FC').parentElement).not.toHaveClass('ground-sun');
  });

  it('names the higher seed as premier of a drawn Grand Final and says why', () => {
    renderGrandFinal({ outcome: 'HIGHER_SEED', memberId: 'second' });

    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent('League Premier');
    expect(banner).toHaveTextContent('Second United');
    expect(banner).not.toHaveTextContent('Fourth FC');
    expect(banner).toHaveTextContent('Grand Final drawn, won as the higher seed');
  });

  it('names the premier of a Grand Final both teams forfeited without calling it a draw', () => {
    renderGrandFinal({ outcome: 'GRAND_FINAL_FORFEITED', memberId: 'fourth' });

    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent('Fourth FC');
    expect(banner).toHaveTextContent('Grand Final forfeited by both teams');
    expect(banner).not.toHaveTextContent('drawn');
  });

  it('says the Grand Final was drawn and names no one when there are no seeds to go by', () => {
    renderGrandFinal({ outcome: 'GRAND_FINAL_DRAWN', memberId: null });

    expect(screen.queryByText('League Premier')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('The Grand Final was drawn.');
  });

  it('shows an outright winner with no note', () => {
    renderGrandFinal({ outcome: 'GRAND_FINAL_WINNER', memberId: 'fourth' }, 'fourth');

    expect(screen.getByRole('status')).toHaveTextContent(/^League PremierFourth FC$/);
  });
});
