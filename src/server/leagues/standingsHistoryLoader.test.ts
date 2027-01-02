import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ currentRound: vi.fn(), readModel: vi.fn() }));

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock('./lineupService', () => ({ loadCurrentCompetitionRound: mocks.currentRound }));
vi.mock('./matchupReadModel', () => ({ loadLeagueMatchupReadModel: mocks.readModel }));

import { buildStandingsHistory } from './standingsHistory';
import { withLiveScores, type LeagueStandingsHistory } from './standingsHistoryLoader';

const now = new Date('2026-07-25T09:00:00.000Z');
const viewer = { leagueId: 'league-1', userId: 'user-1', now };
const ladderRow = (memberId: string, wins: number) => ({
  memberId,
  teamName: memberId.toUpperCase(),
  teamLogoUrl: null,
  wins,
  losses: 1 - wins,
  draws: 0,
  categoryWins: wins ? 6 : 3,
  categoryLosses: wins ? 3 : 6,
  categoryDraws: 0,
  draftSlot: null,
});
const game = (round: number, status: 'FINAL' | 'SCHEDULED') => ({
  id: `m-${round}`,
  round,
  phase: 'REGULAR' as const,
  status,
  homeMemberId: 'a',
  awayMemberId: 'b',
  byeMemberId: null,
  homeCategoryWins: status === 'FINAL' ? 6 : 0,
  awayCategoryWins: status === 'FINAL' ? 3 : 0,
  drawnCategories: 0,
  winnerMemberId: status === 'FINAL' ? 'a' : null,
});
const history: LeagueStandingsHistory = {
  ...buildStandingsHistory({
    ladder: [ladderRow('a', 1), ladderRow('b', 0)],
    // A round in play is stored as SCHEDULED, 0–0, until its matchups are final.
    matchups: [game(1, 'FINAL'), game(2, 'SCHEDULED'), game(3, 'SCHEDULED')],
    finalsTeams: 1,
    scoringMode: 'H2H_MOST_CATEGORIES',
    categoryCount: 9,
  }),
  regularSeasonRounds: 3,
  finalsMatchups: [],
};
const live = {
  round: 2,
  categories: Array.from({ length: 9 }, (_, index) => ({ key: `category-${index}` })),
  leagueMatchups: [
    {
      id: 'm-2',
      status: 'LIVE',
      home: { id: 'a', categoryWins: 2 },
      away: { id: 'b', categoryWins: 6 },
    },
  ],
};

describe('withLiveScores', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.currentRound.mockResolvedValue({
      round: 2,
      startsAt: new Date('2026-07-23T09:00:00.000Z'),
    });
    mocks.readModel.mockResolvedValue(live);
  });

  it('shows the round in play and leaves the ladder, form and finals chances alone', async () => {
    const shown = await withLiveScores(history, viewer);

    expect(mocks.readModel).toHaveBeenCalledWith({
      leagueId: 'league-1',
      userId: 'user-1',
      round: 2,
      canManage: false,
    });
    expect(shown.liveRound).toBe(2);
    expect(shown.rounds.map((round) => round.status)).toEqual(['FINAL', 'LIVE', 'SCHEDULED']);
    expect(shown.teams[1]?.results[1]).toMatchObject({
      status: 'LIVE',
      result: null,
      categoriesFor: 6,
      categoriesAgainst: 2,
      categoriesDrawn: 1,
      matchupId: 'm-2',
    });
    expect(shown.teams[1]?.upcoming).toEqual({ round: 2, opponentId: 'a', status: 'LIVE' });
    const counted = (teams: typeof history.teams) =>
      teams.map(({ results: _results, upcoming: _upcoming, ...rest }) => rest);
    expect(counted(shown.teams)).toEqual(counted(history.teams));
    expect(shown.completedRounds).toEqual(history.completedRounds);
  });

  it('puts the live score on a final in the bracket', async () => {
    const final = {
      ...game(2, 'SCHEDULED'),
      bracketKey: 'GF',
      homeTeamName: 'A',
      awayTeamName: 'B',
    };
    const shown = await withLiveScores({ ...history, finalsMatchups: [final] }, viewer);
    expect(shown.finalsMatchups).toEqual([
      { ...final, status: 'LIVE', homeCategoryWins: 2, awayCategoryWins: 6 },
    ]);
  });

  it('reads no matchups before the round starts or once it is final', async () => {
    mocks.currentRound.mockResolvedValue({
      round: 2,
      startsAt: new Date('2026-07-26T09:00:00.000Z'),
    });
    expect(await withLiveScores(history, viewer)).toBe(history);
    mocks.currentRound.mockResolvedValue({
      round: 1,
      startsAt: new Date('2026-07-16T09:00:00.000Z'),
    });
    expect(await withLiveScores(history, viewer)).toBe(history);
    expect(mocks.readModel).not.toHaveBeenCalled();
  });

  it('still answers with the ladder when the live scores do not load', async () => {
    mocks.readModel.mockRejectedValue(new Error('No match data'));
    expect(await withLiveScores(history, viewer)).toBe(history);
  });
});
