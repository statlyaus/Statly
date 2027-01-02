import { render, screen, within } from '@testing-library/react';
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
  const before = {
    teams: [
      { memberId: 'me', teamName: 'My FC', rank: 1, wins: 2, losses: 0, draws: 0 },
      { memberId: 'them', teamName: 'Their FC', rank: 2, wins: 0, losses: 2, draws: 0 },
    ],
    viewerMemberId: 'me',
    finalsTeams: 4,
    completedRounds: [1],
    liveRound: null,
    finalsMatchups: [],
  } as unknown as StandingsData;

  it('fills the places from the ladder, with no links, before the finals have teams', () => {
    render(<StandingsFinalsBracket data={before} leagueId="league-1" />);

    const semis = within(screen.getByRole('list', { name: 'Semi Finals' }));
    expect(semis.getByText('My FC')).toHaveTextContent('My FC (your team)');
    expect(semis.getByText('2–0')).toBeInTheDocument();
    expect(screen.queryByText(/^Round/)).not.toBeInTheDocument();
    const [grandFinal] = within(screen.getByRole('list', { name: 'Grand Final' })).getAllByRole(
      'listitem'
    );
    expect(grandFinal).toHaveTextContent('1st or 4th2nd or 3rd');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows no records before round 1', () => {
    render(
      <StandingsFinalsBracket data={{ ...before, completedRounds: [] }} leagueId="league-1" />
    );

    expect(screen.queryByText('My FC')).not.toBeInTheDocument();
    expect(screen.queryByText(/\d–\d/)).not.toBeInTheDocument();
  });

  it('marks a live week, and no winner until the game is final', () => {
    render(
      <StandingsFinalsBracket
        data={
          {
            ...before,
            finalsMatchups: [
              {
                id: 'sf',
                round: 11,
                bracketKey: 'SF_1_V_4',
                status: 'LIVE',
                homeMemberId: 'me',
                awayMemberId: 'them',
                homeTeamName: 'My FC',
                awayTeamName: 'Their FC',
                homeCategoryWins: 6,
                awayCategoryWins: 3,
                drawnCategories: 0,
                winnerMemberId: null,
              },
            ],
          } as unknown as StandingsData
        }
        leagueId="league-1"
      />
    );

    expect(screen.getByText('Live')).toBeInTheDocument();
    expect(screen.getByText('Round 11')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveTextContent(/My FC.*6.*Their FC.*3/);
    expect(screen.queryByText('(won)')).not.toBeInTheDocument();
  });

  /** The Grand Final tile, where the premier's side says "(won)". */
  const grandFinal = () => within(screen.getByRole('list', { name: 'Grand Final' }));

  it('marks the higher seed as the winner of a drawn Grand Final and says why', () => {
    renderGrandFinal({ outcome: 'HIGHER_SEED', memberId: 'second' });

    expect(grandFinal().getByRole('link')).toHaveTextContent('Fourth FC4Second United4 (won)');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Grand Final drawn, won as the higher seed'
    );
  });

  it('marks the premier of a Grand Final both teams forfeited without calling it a draw', () => {
    renderGrandFinal({ outcome: 'GRAND_FINAL_FORFEITED', memberId: 'fourth' });

    expect(grandFinal().getByRole('link')).toHaveTextContent('Fourth FC4 (won)Second United4');
    expect(screen.getByRole('status')).toHaveTextContent(/^Grand Final forfeited by both teams$/);
  });

  it('says the Grand Final was drawn and marks no one when there are no seeds to go by', () => {
    renderGrandFinal({ outcome: 'GRAND_FINAL_DRAWN', memberId: null });

    expect(screen.queryByText('(won)')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('The Grand Final was drawn.');
  });

  it('marks an outright winner with no note', () => {
    renderGrandFinal({ outcome: 'GRAND_FINAL_WINNER', memberId: 'fourth' }, 'fourth');

    expect(grandFinal().getByRole('link')).toHaveTextContent('Fourth FC5 (won)Second United4');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
