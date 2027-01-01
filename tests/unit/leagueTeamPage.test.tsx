import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LeagueTeamPage from '@/app/(app)/leagues/[id]/teams/[memberId]/page';

const mocks = vi.hoisted(() => ({ team: vi.fn(), detail: vi.fn(), digest: vi.fn() }));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserIdFromServerContext: async () => 'user-1',
}));
vi.mock('@/server/leagues/memberLeagueOptions', () => ({ loadMemberLeagueOptions: vi.fn() }));
vi.mock('@/server/leagues/leagueDetail', () => ({ loadAuthorizedLeagueDetail: mocks.detail }));
vi.mock('@/server/leagues/trades/tradeReadModel', () => ({
  loadAuthorizedLeagueTradeDigest: mocks.digest,
}));
vi.mock('@/server/leagues/teamRosterReadModel', () => ({
  loadAuthorizedLeagueTeamRoster: mocks.team,
}));
vi.mock('@/app/(app)/leagues/[id]/teams/[memberId]/LeagueTeamPageClient', () => ({
  default: ({ viewedTeam }: { viewedTeam: { memberId: string; teamName: string } }) => (
    <p>{`${viewedTeam.teamName} (${viewedTeam.memberId})`}</p>
  ),
}));

const openTeam = () =>
  LeagueTeamPage({ params: Promise.resolve({ id: 'league-1', memberId: 'member-2' }) });
const team = (isYours: boolean) => ({
  ok: true,
  roster: { memberId: 'member-2', teamName: 'Hard Ball Gets', isYours, players: [] },
});

describe('league team page', () => {
  beforeEach(() => {
    mocks.team.mockResolvedValue(team(false));
    mocks.detail.mockResolvedValue({
      ok: true,
      league: { id: 'league-1', name: 'Footy League', ownerId: 'user-9' },
      members: [],
    });
    mocks.digest.mockResolvedValue(null);
  });

  it('shows another coach’s team, with or without the trade count', async () => {
    mocks.digest.mockRejectedValue(new Error('down'));
    render(await openTeam());
    expect(screen.getByText('Hard Ball Gets (member-2)')).toBeInTheDocument();
  });

  it('sends a coach to My Team for their own', async () => {
    mocks.team.mockResolvedValue(team(true));
    await expect(openTeam()).rejects.toThrow('redirect:/leagues/league-1?tab=lineup');
  });

  it('has no page for a team that is not in the league', async () => {
    mocks.team.mockResolvedValue({ ok: false, status: 'not-found' });
    await expect(openTeam()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
