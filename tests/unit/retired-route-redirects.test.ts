import { beforeEach, describe, expect, it, vi } from 'vitest';

import LeaderboardPage from '@/app/(app)/leaderboard/page';
import RoundMatchesPage from '@/app/(app)/matches/[round]/page';
import PlayerAnalysisPage from '@/app/(app)/player-analysis/page';
import PlayerRankingsPage from '@/app/(app)/player-rankings/page';
import RostersPage from '@/app/(app)/rosters/page';
import StatsPage from '@/app/(app)/stats/page';
import WaiversPage from '@/app/(app)/waivers/page';

const mocks = vi.hoisted(() => ({
  userId: 'user-1' as string | null,
  leagues: [] as Array<{ id: string; name: string; inSeason?: boolean }>,
  lastLeagueId: undefined as string | undefined,
}));

class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super(`redirect:${url}`);
  }
}

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'statly_last_league_id' && mocks.lastLeagueId
        ? { value: mocks.lastLeagueId }
        : undefined,
  }),
}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserIdFromServerContext: async () => mocks.userId,
}));

vi.mock('@/server/leagues/memberLeagueOptions', () => ({
  loadMemberLeagueOptions: async () => mocks.leagues,
}));

async function redirectTarget(render: () => unknown): Promise<string> {
  try {
    await render();
  } catch (error) {
    if (error instanceof RedirectSignal) return error.url;
    throw error;
  }
  throw new Error('expected a redirect');
}

function waivers(league?: string) {
  return () => WaiversPage({ searchParams: Promise.resolve(league ? { league } : {}) });
}

function rosters(league?: string) {
  return () => RostersPage({ searchParams: Promise.resolve(league ? { league } : {}) });
}

function leaderboard(league?: string) {
  return () => LeaderboardPage({ searchParams: Promise.resolve(league ? { league } : {}) });
}

describe('retired routes redirect on the server', () => {
  beforeEach(() => {
    mocks.userId = 'user-1';
    mocks.lastLeagueId = undefined;
    mocks.leagues = [
      { id: 'league-new', name: 'Newest' },
      { id: 'league-old', name: 'Oldest' },
    ];
  });

  it('sends /player-analysis to the players board', async () => {
    await expect(redirectTarget(() => PlayerAnalysisPage())).resolves.toBe('/players');
  });

  it('sends /stats to the players board', async () => {
    await expect(redirectTarget(() => StatsPage())).resolves.toBe('/players');
  });

  it('sends /player-rankings to the nine-category rankings', async () => {
    await expect(redirectTarget(() => PlayerRankingsPage())).resolves.toBe('/rankings');
  });

  it('sends /matches/[round] to that round of the AFL fixture', async () => {
    const matches = (round: string) => () =>
      RoundMatchesPage({ params: Promise.resolve({ round }) });
    await expect(redirectTarget(matches('24'))).resolves.toBe('/fixture?round=24');
    await expect(redirectTarget(matches('0'))).resolves.toBe('/fixture?round=0');
    await expect(redirectTarget(matches('next'))).resolves.toBe('/fixture');
  });

  it('sends /leaderboard?league= to that league standings tab when the viewer is a member', async () => {
    await expect(redirectTarget(leaderboard('league-old'))).resolves.toBe(
      '/leagues/league-old?tab=standings'
    );
  });

  it('falls back to the most recently joined league for a missing or foreign league id', async () => {
    await expect(redirectTarget(leaderboard())).resolves.toBe('/leagues/league-new?tab=standings');
    await expect(redirectTarget(leaderboard('someone-elses-league'))).resolves.toBe(
      '/leagues/league-new?tab=standings'
    );
  });

  it('prefers the last-visited league, then one being played, over the newest', async () => {
    mocks.leagues[1].inSeason = true;
    await expect(redirectTarget(leaderboard())).resolves.toBe('/leagues/league-old?tab=standings');

    mocks.leagues = [{ id: 'league-newest', name: 'Third' }, ...mocks.leagues];
    mocks.lastLeagueId = 'league-new';
    await expect(redirectTarget(leaderboard())).resolves.toBe('/leagues/league-new?tab=standings');
    await expect(redirectTarget(leaderboard('league-newest'))).resolves.toBe(
      '/leagues/league-newest?tab=standings'
    );

    mocks.lastLeagueId = 'a-league-they-left';
    await expect(redirectTarget(leaderboard())).resolves.toBe('/leagues/league-old?tab=standings');
  });

  it('sends a viewer with no league to the dashboard', async () => {
    mocks.leagues = [];
    await expect(redirectTarget(leaderboard())).resolves.toBe('/dashboard');
  });

  it('sends a signed-out viewer to login and back', async () => {
    mocks.userId = null;
    await expect(redirectTarget(leaderboard('league-old'))).resolves.toBe(
      '/login?next=%2Fleaderboard'
    );
  });

  it('sends /waivers to the Waivers tab of the requested league, or the most recently joined one', async () => {
    await expect(redirectTarget(waivers('league-old'))).resolves.toBe(
      '/leagues/league-old?tab=waivers'
    );
    await expect(redirectTarget(waivers())).resolves.toBe('/leagues/league-new?tab=waivers');
    await expect(redirectTarget(waivers('someone-elses-league'))).resolves.toBe(
      '/leagues/league-new?tab=waivers'
    );
  });

  it('sends /waivers to the dashboard without a league and to sign-in without a session', async () => {
    mocks.leagues = [];
    await expect(redirectTarget(waivers())).resolves.toBe('/dashboard');

    mocks.userId = null;
    await expect(redirectTarget(waivers())).resolves.toBe('/login?next=%2Fwaivers');
  });

  it('sends /rosters to the Roster tab of the requested league, or the most recently joined one', async () => {
    await expect(redirectTarget(rosters('league-old'))).resolves.toBe(
      '/leagues/league-old?tab=roster'
    );
    await expect(redirectTarget(rosters('someone-elses-league'))).resolves.toBe(
      '/leagues/league-new?tab=roster'
    );
  });

  it('sends /rosters to the dashboard without a league and to sign-in without a session', async () => {
    mocks.leagues = [];
    await expect(redirectTarget(rosters())).resolves.toBe('/dashboard');

    mocks.userId = null;
    await expect(redirectTarget(rosters())).resolves.toBe('/login?next=%2Frosters');
  });
});
