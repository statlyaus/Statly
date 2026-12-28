import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PickupsTable } from '@/components/basketball/pickups/PickupsTable';
import type { SearchParams } from '@/components/basketball/analysis/searchParams';

const mocks = vi.hoisted(() => ({ pool: vi.fn(), rotation: vi.fn(), outlook: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/server/basketball/readModels/leaguePage', () => ({
  loadLeagueForPage: async () => ({
    userId: 'user-1',
    league: {
      id: 'league-1',
      name: 'Hoops',
      season: 2027,
      categories: ['PTS'],
      auctionBudget: null,
      myTeamId: 'team-1',
      rosterSpots: [],
    },
  }),
}));
vi.mock('@/server/basketball/readModels/matchupModel', () => ({
  resolveWeek: () => ({ week: 1, lastWeek: 20 }),
}));
vi.mock('@/server/basketball/readModels/weekSchedule', () => ({
  loadWeekSchedule: async () => ({ gamesByTeam: {} }),
}));
vi.mock('@/server/basketball/readModels/playerPool', () => ({ loadPlayerPool: mocks.pool }));
vi.mock('@/server/basketball/readModels/rotationModel', () => ({ loadRotation: mocks.rotation }));
vi.mock('@/server/basketball/readModels/roleOutlook', () => ({ loadOutlook: mocks.outlook }));

import OutlookPage from './outlook/page';
import PlayersPage from './players/page';
import RotationPage from './rotation/page';

const knee = { status: 'OUT', detail: 'Knee', expectedReturnOn: null, seasonEnding: true };
/** Every field the three tables read; one row can stand in for all of them. */
const line = {
  stats: { pts: 1, fg3m: 1, reb: 1, ast: 1, stl: 1, blk: 1, tov: 1 },
  fgPct: 0.5,
  ftPct: 0.8,
  vsSeason: { pts: 0 },
  expectedGames: 4,
  backToBacks: 0,
  oppDefence: 0,
  minutes: 30,
  teammateShift: 0,
  teamGamesLeft: 60,
};
function player(index: number, extra: object = {}) {
  return {
    playerId: `p${index}`,
    fullName: `Player ${index}`,
    teamId: 'BOS',
    teamCode: 'BOS',
    positions: ['G', 'F'],
    injury: null,
    owner: { kind: 'FREE_AGENT', teamName: null },
    gamesThisSeason: 5,
    gamesLastSeason: 70,
    minutesPerGame: 30,
    perGame: { points: 20 },
    categoryZ: { PTS: 1 },
    value: 1,
    rank: index + 1,
    auctionDollars: null,
    gamesPlayed: 5,
    gamesStarted: 5,
    startsLast5: 5,
    teamGamesLast5: 5,
    lastGame: 'STARTED',
    coachDnpsLast10: 0,
    lastCoachDnpOn: null,
    fiveChange: null,
    role: {
      ...line,
      drivers: [],
      injuryMinutesShift: 0,
      minutesChange: 0,
      minutesLast5: 30,
      minutesNext5: 30,
      minutesRange80: { low: 25, high: 35 },
      chanceMinutesUp3: 0.2,
      chanceMinutesDown3: 0.2,
      usageLast5: 20,
      usageNext5: 20,
      totalUsageNext5: 12,
      totalUsageChange: 0,
      biggerRoleGames: 0,
      gamesPlayed: 5,
    },
    next5: line,
    restOfSeason: line,
    expectedGamesThisWeek: 3,
    alert: null,
    relevant: true,
    ...extra,
  };
}

const pages = { players: PlayersPage, rotation: RotationPage, outlook: OutlookPage };
type PageName = keyof typeof pages;

async function renderPage(page: PageName, searchParams: SearchParams = {}) {
  return render(
    await pages[page]({
      params: Promise.resolve({ leagueId: 'league-1' }),
      searchParams: Promise.resolve(searchParams),
    })
  );
}

const header = (name: RegExp) => screen.getByRole('columnheader', { name });
const sortHref = (name: RegExp) => header(name).querySelector('a')?.getAttribute('href');

beforeEach(() => {
  const players = [
    player(0, { injury: knee, teamId: null }),
    ...Array.from({ length: 149 }, (_, index) => player(index + 1)),
  ];
  mocks.pool.mockResolvedValue({
    season: 2027,
    lastSeason: 2026,
    leaguePunts: [],
    punts: [],
    players: players.map((row, index) => (index === 0 ? { ...row, teamCode: null } : row)),
    statsUpdatedAt: null,
    typicalGamesThisSeason: 5,
  });
  mocks.rotation.mockResolvedValue({
    statsUpdatedAt: null,
    teams: [],
    players: players.map((row) => ({ ...row, role: 'Starter' })),
    opponentName: null,
    alerts: { mine: [], opponent: [] },
    freeAgentRoleUps: [],
  });
  mocks.outlook.mockResolvedValue({
    statsUpdatedAt: null,
    injuriesFetchedAt: null,
    injuriesStale: false,
    opponentName: null,
    players: players.slice(0, 2),
  });
});

describe('basketball table sort links', () => {
  const base = '/basketball/league-1';

  it.each([
    // The default column turns round; other columns start in their own direction.
    ['players', {}, /by total value/, 'descending', '/players?dir=asc'],
    ['players', { dir: 'asc' }, /by total value/, 'ascending', '/players'],
    ['players', {}, /by name/, 'none', '/players?sort=name'],
    ['players', { sort: 'name' }, /by name/, 'ascending', '/players?sort=name&dir=desc'],
    ['players', { sort: 'name', dir: 'desc' }, /by total value/, 'none', '/players'],
    ['players', { fa: '1', limit: '200' }, /by points value/, 'none', '/players?fa=1&sort=PTS'],
    ['rotation', {}, /by alert level/, 'descending', '/rotation?dir=asc'],
    ['rotation', { limit: '200' }, /by games played/, 'none', '/rotation?sort=gp'],
    ['rotation', { sort: 'gp' }, /by games played/, 'descending', '/rotation?sort=gp&dir=asc'],
    ['rotation', { sort: 'gp', dir: 'asc' }, /by alert level/, 'none', '/rotation'],
    ['outlook', {}, /by total usage/, 'descending', '/outlook?dir=asc'],
    ['outlook', {}, /by name/, 'none', '/outlook?sort=name'],
    // The rest-of-season view has its own default column.
    [
      'outlook',
      { view: 'ros' },
      /by minutes a game played/,
      'descending',
      '/outlook?view=ros&dir=asc',
    ],
    [
      'outlook',
      { view: 'ros', sort: 'pts' },
      /by minutes a game played/,
      'none',
      '/outlook?view=ros',
    ],
    // Outlook has no row limit, so it leaves the param alone.
    ['outlook', { limit: '200' }, /by points a game/, 'none', '/outlook?limit=200&sort=pts'],
  ] as const)('%s %j: %s is %s and links to %s', async (page, params, name, state, href) => {
    await renderPage(page, params);

    expect(header(name)).toHaveAttribute('aria-sort', state);
    expect(sortHref(name)).toBe(`${base}${href}`);
  });
});

describe('basketball table footers', () => {
  it.each([
    [
      'players',
      'Showing 100 of 150 players. Each category shows the per-game number (percentages with attempts) above its z-score; shading follows the z-score, coloured above the pool average and grey below. Struck-through categories are punted.',
    ],
    [
      'rotation',
      'Showing 100 of 150 players. A traded player counts games for his current team only.',
    ],
  ] as const)('%s counts the rows shown and links to more', async (page, text) => {
    const { unmount } = await renderPage(page, { sort: 'name' });
    expect(screen.getByText(/^Showing 100 of 150 players\./u).textContent).toBe(text);
    expect(screen.getByRole('link', { name: 'Show 100 more' })).toHaveAttribute(
      'href',
      `/basketball/league-1/${page}?sort=name&limit=200`
    );
    unmount();

    await renderPage(page, { limit: '200' });
    expect(screen.getByText(/^Showing 150 of 150 players\./u)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Show 100 more' })).not.toBeInTheDocument();
  });
});

describe('basketball player cells', () => {
  it.each([
    ['players', 'No team · G/F', 'OUT ruled out: Knee'],
    ['rotation', 'BOS · G/F', 'OUT ruled out: Knee'],
    ['outlook', 'BOS · G/F', 'OUT · season ruled out: Knee, out for the season'],
  ] as const)('%s shows name, team, positions and injury', async (page, team, injury) => {
    await renderPage(page);

    const [injured, healthy] = screen.getAllByRole('rowheader');
    expect(injured.textContent).toBe(`Player 0${team}${injury}`);
    expect(healthy.textContent).toBe('Player 1BOS · G/F');
  });

  it('pickups shows name, team, positions and injury', () => {
    const row = player(0, { injury: knee, teamCode: null, positions: [] }) as never;
    render(
      <PickupsTable
        rows={[{ player: row, gamesLeft: 3, plan: null }]}
        now={null}
        leagueId="league-1"
        userId="user-1"
      />
    );
    expect(screen.getByRole('rowheader').textContent).toBe(
      'Player 0No team · –OUT ruled out: Knee'
    );
  });
});
