import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildStandingsHistory } from '@/server/leagues/standingsHistory';
import type { League, LeagueMember } from '@/types/leagues';

import { LeagueHeader } from './LeagueHeader';

const league = { id: 'league-1', name: 'Test League', maxTeams: 4 } as League;
const members = [
  { id: 'you', userId: 'user-1', teamName: 'Robbo Rockers' },
  { id: 'alpha', userId: 'user-2', teamName: 'Alpha FC' },
  { id: 'left', userId: 'user-3', teamName: 'Gone FC', isActive: false },
] as LeagueMember[];

const row = (memberId: string, teamName: string, wins: number) => ({
  memberId,
  teamName,
  teamLogoUrl: null,
  wins,
  losses: 1 - wins,
  draws: 0,
  categoryWins: wins ? 6 : 3,
  categoryLosses: wins ? 3 : 6,
  categoryDraws: 0,
  draftSlot: null,
});
const game = (round: number, status: 'FINAL' | 'LIVE', home: number, away: number) => ({
  round,
  phase: 'REGULAR' as const,
  status,
  homeMemberId: 'alpha',
  awayMemberId: 'you',
  byeMemberId: null,
  homeCategoryWins: home,
  awayCategoryWins: away,
  drawnCategories: 9 - home - away,
  winnerMemberId: status === 'FINAL' ? 'alpha' : null,
});
const standings = {
  ...buildStandingsHistory({
    ladder: [row('alpha', 'Alpha FC', 1), row('you', 'Robbo Rockers', 0)],
    matchups: [game(1, 'FINAL', 6, 3), game(2, 'LIVE', 2, 5)],
    finalsTeams: 1,
    scoringMode: 'H2H_MOST_CATEGORIES',
    categoryCount: 9,
  }),
  regularSeasonRounds: 2,
  viewerMemberId: 'you',
};

describe('LeagueHeader', () => {
  it('shows your team, place, record and live score, with your score first', () => {
    render(
      <LeagueHeader
        league={league}
        members={members}
        currentUserId="user-1"
        standings={standings}
      />
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Test League' })).toBeInTheDocument();
    expect(screen.getByText('2nd')).toBeInTheDocument();
    expect(screen.getByText('0–1')).toBeInTheDocument();
    const matchup = screen.getByRole('link');
    expect(matchup).toHaveAttribute('href', '/leagues/league-1?tab=matchups&round=2');
    expect(within(matchup).getByText('Live')).toBeInTheDocument();
    expect(matchup).toHaveTextContent(/5.*2/);
  });

  it('counts the teams instead of a place before the first round', () => {
    render(
      <LeagueHeader
        league={league}
        members={members}
        currentUserId="user-1"
        standings={{ ...standings, completedRounds: [], liveRound: null, rounds: [] }}
      />
    );

    expect(screen.getByText('2 of 4 teams')).toBeInTheDocument();
    expect(screen.queryByText('2nd')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('names only the league for someone with no team in it', () => {
    render(<LeagueHeader league={league} members={members} standings={null} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Test League' })).toBeInTheDocument();
    expect(screen.queryByText('Robbo Rockers')).not.toBeInTheDocument();
  });
});
