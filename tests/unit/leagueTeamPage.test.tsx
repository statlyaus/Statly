import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LeagueTeamRosterPage from '@/app/(app)/leagues/[id]/teams/[memberId]/page';

const mocks = vi.hoisted(() => ({ roster: vi.fn(), standings: vi.fn() }));

vi.mock('next/navigation', () => ({ notFound: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserIdFromServerContext: async () => 'user-1',
}));
vi.mock('@/server/leagues/memberLeagueOptions', () => ({ loadMemberLeagueOptions: vi.fn() }));
vi.mock('@/server/leagues/teamRosterReadModel', () => ({
  loadAuthorizedLeagueTeamRoster: mocks.roster,
}));
vi.mock('@/server/leagues/standingsHistoryLoader', () => ({
  loadLeagueStandingsHistory: mocks.standings,
}));

const renderTeam = async () =>
  render(
    await LeagueTeamRosterPage({
      params: Promise.resolve({ id: 'league-1', memberId: 'member-2' }),
    })
  );

describe('league team page', () => {
  beforeEach(() => {
    mocks.roster.mockResolvedValue({
      ok: true,
      roster: { memberId: 'member-2', teamName: 'Hard Ball Gets', isYours: false, players: [] },
    });
  });

  it('shows the ladder place and record, and leads to the team’s current matchup', async () => {
    mocks.standings.mockResolvedValue({
      teams: [
        { memberId: 'member-3', teamName: 'Goal Square Gang' },
        {
          memberId: 'member-2',
          rank: 2,
          played: 3,
          wins: 2,
          losses: 1,
          draws: 0,
          upcoming: { round: 4, opponentId: 'member-3', status: 'SCHEDULED' },
          results: [{ round: 4, matchupId: 'm-4' }],
        },
      ],
    });
    await renderTeam();

    expect(screen.getByText(/^2nd of 2 · 2–1 · 0 rostered players$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Round 4 v Goal Square Gang' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=matchups&round=4&matchup=m-4'
    );
  });

  it('still shows the roster when the ladder does not load', async () => {
    mocks.standings.mockRejectedValue(new Error('down'));
    await renderTeam();

    expect(screen.getByRole('heading', { name: 'Hard Ball Gets' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Round/ })).not.toBeInTheDocument();
  });
});
