/**
 * Two scoring runs for the same round that overlap (the hourly job and a commissioner, or two jobs).
 * Both read the lineups before either has made the autosubs. One scores the round; the other finds
 * the lineups changed under it and stands down, having scored nothing. Runs the real recalculation on
 * PostgreSQL; only the AFL provider is stubbed, and it holds both runs until both have read.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const provider = vi.hoisted(() => ({
  stats: [] as unknown[],
  /** How many stat reads to wait for before answering any of them. */
  holdFor: 1,
  waiting: [] as Array<() => void>,
}));
vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatches: vi.fn().mockResolvedValue([]),
  getRoundMatchesResult: vi.fn(() =>
    Promise.resolve({
      ok: true,
      matches: [{ match_uid: 'afl-1', status: 'final', home_team: 'GWS', away_team: 'Geelong' }],
    })
  ),
  getRoundPlayerStatsResult: vi.fn(async () => {
    await new Promise<void>((resolve) => {
      provider.waiting.push(resolve);
      if (provider.waiting.length < provider.holdFor) return;
      for (const release of provider.waiting.splice(0)) release();
    });
    return { ok: true, stats: provider.stats };
  }),
}));

import { prisma } from '@/lib/prisma';
import { recalculateLeagueRoundMatchups } from '@/server/leagues/matchupReadModel';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-overlaprun';
const LEAGUE = `${P}-league`;
const SEASON = `${P}-season`;
const NUMBERS = [1, 2, 3, 4];
const USERS = NUMBERS.map((n) => `${P}-u${n}`);
const MEMBERS = NUMBERS.map((n) => `${P}-m${n}`);
/** Each team starts a player who did not play, with one on the interchange who did. */
const STARTERS = NUMBERS.map((n) => `${P}-start${n}`);
const SUBS = NUMBERS.map((n) => `${P}-sub${n}`);

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [...STARTERS, ...SUBS],
    settingsIds: [`${P}-settings`],
    userIds: USERS,
  });

async function seedLeague() {
  await prisma.user.createMany({
    data: USERS.map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: `${P}-settings`,
      rosterSize: 2,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 120,
      draftType: 'SNAKE',
      pickOrder: 'MANUAL',
      waiverRule: 'ROLLING',
      timeZone: 'Australia/Melbourne',
      competitionRulesVersion: 1,
      competitionStatus: 'ACTIVE',
      scoringMode: 'H2H_MOST_CATEGORIES',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Overlapping runs',
      inviteCode: 'INTOVRUN',
      ownerId: USERS[0]!,
      settingsId: `${P}-settings`,
      categoriesJson: ['goals'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2026 season', year: 2026 },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  await prisma.leagueMember.createMany({
    data: MEMBERS.map((id, index) => ({
      id,
      leagueId: LEAGUE,
      userId: USERS[index]!,
      role: index === 0 ? ('OWNER' as const) : ('MANAGER' as const),
      teamName: id,
    })),
  });
  await prisma.player.createMany({
    data: [...STARTERS, ...SUBS].map((id) => ({ id, name: id, club: 'GWS', position: 'MID' })),
  });
  await prisma.leagueRosterPlayer.createMany({
    data: MEMBERS.flatMap((memberId, index) =>
      [STARTERS[index]!, SUBS[index]!].map((playerId) => ({ leagueId: LEAGUE, memberId, playerId }))
    ),
  });
  for (const [index, memberId] of MEMBERS.entries()) {
    await prisma.leagueLineup.create({
      data: {
        leagueId: LEAGUE,
        seasonId: SEASON,
        memberId,
        round: 1,
        players: {
          create: [
            { playerId: STARTERS[index]!, slot: 'MID', slotIndex: 0 },
            { playerId: SUBS[index]!, slot: 'INTERCHANGE', slotIndex: 0 },
          ],
        },
      },
    });
  }
  // Round 2 stays open, so the regular season is not over and no finals are seeded.
  for (const round of [1, 2]) {
    await prisma.leagueCompetitionRound.create({
      data: {
        id: `${P}-r${round}`,
        leagueId: LEAGUE,
        seasonId: SEASON,
        fixtureVersion: 1,
        round,
        aflRound: round,
      },
    });
  }
  await prisma.leagueMatchup.createMany({
    data: [0, 2].map((home) => ({
      leagueId: LEAGUE,
      round: 1,
      fixtureVersion: 1,
      competitionRoundId: `${P}-r1`,
      homeMemberId: MEMBERS[home]!,
      awayMemberId: MEMBERS[home + 1]!,
    })),
  });
}

const statRow = (playerId: string, minutes: number, goals: number) => ({
  player_uid: playerId,
  match_uid: 'afl-1',
  round_number: 1,
  stats: { minutes, goals },
});
const score = () => recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: 1 });

describe('two scoring runs that overlap', () => {
  beforeEach(async () => {
    await removeFixture();
    await seedLeague();
    provider.waiting = [];
    provider.stats = [
      ...STARTERS.map((id) => statRow(id, 0, 0)),
      ...SUBS.map((id, index) => statRow(id, 80, index + 1)),
    ];
  });
  afterAll(removeFixture);

  it('scores the round once; the other run stands down and says it scored nothing', async () => {
    provider.holdFor = 2;

    const results = await Promise.all([score(), score()]);

    const stoodDown = results.filter((result) => result && 'blocked' in result);
    expect(stoodDown).toEqual([
      expect.objectContaining({ blocked: 'OVERTAKEN_BY_ANOTHER_RUN', recalculated: 0, scores: [] }),
    ]);
    expect(results.filter((result) => result?.recalculated === 2)).toEqual([
      expect.objectContaining({ status: 'FINAL' }),
    ]);
    // Every autosub was made once, and the round was scored on them.
    expect(
      await prisma.leagueLineupAutosub.count({ where: { lineup: { leagueId: LEAGUE } } })
    ).toBe(4);
    const goals = await prisma.leagueMatchupScore.findMany({
      where: { leagueId: LEAGUE },
      orderBy: { memberId: 'asc' },
      select: { pointsFor: true, status: true },
    });
    expect(goals).toEqual([1, 2, 3, 4].map((pointsFor) => ({ pointsFor, status: 'FINAL' })));

    // The next run scores as usual.
    provider.holdFor = 1;
    await expect(score()).resolves.toMatchObject({ status: 'FINAL', recalculated: 2 });
  });
});
