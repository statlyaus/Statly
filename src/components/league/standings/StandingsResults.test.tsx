import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildStandingsHistory } from '@/server/leagues/standingsHistory';

import { StandingsResults } from './StandingsResults';
import type { StandingsData } from './standingsFormat';

const team = (memberId: string, teamName: string) => ({
  memberId,
  teamName,
  teamLogoUrl: null,
  wins: 0,
  losses: 0,
  draws: 0,
  categoryWins: 0,
  categoryLosses: 0,
  categoryDraws: 0,
  draftSlot: null,
});
const game = (id: string, round: number, home: string, away: string, played: boolean) => ({
  id,
  round,
  phase: 'REGULAR' as const,
  status: played ? ('FINAL' as const) : ('SCHEDULED' as const),
  homeMemberId: home,
  awayMemberId: away,
  byeMemberId: null,
  homeCategoryWins: played ? 6 : 0,
  awayCategoryWins: played ? 3 : 0,
  drawnCategories: 0,
  winnerMemberId: played ? home : null,
});

const data: StandingsData = {
  ...buildStandingsHistory({
    ladder: [team('you', 'Your team'), team('a', 'Alpha'), team('b', 'Bravo')],
    matchups: [game('m-1', 1, 'a', 'b', true), game('m-2', 2, 'a', 'b', false)],
    finalsTeams: 0,
    scoringMode: 'H2H_MOST_CATEGORIES',
    categoryCount: 9,
  }),
  regularSeasonRounds: 2,
  viewerMemberId: 'you',
};

describe('StandingsResults', () => {
  it('opens any scored matchup in the Match Centre, not only the viewer’s', () => {
    render(<StandingsResults data={data} leagueId="league-1" />);

    for (const name of ['Round 1: Alpha won 6–3 v Bravo', 'Round 1: Bravo lost 3–6 v Alpha']) {
      expect(screen.getByRole('link', { name })).toHaveAttribute(
        'href',
        '/leagues/league-1?tab=matchups&round=1&matchup=m-1'
      );
    }
    expect(screen.getByText('Round 2: Alpha plays v Bravo')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Round 2/ })).not.toBeInTheDocument();
  });
});
