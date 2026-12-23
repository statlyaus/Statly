/**
 * Finals seeds are fixed when the regular season first ends. A later re-score of a regular round
 * (commissioner recalculate, No Losers result correction) or a finalist leaving the league must not
 * re-seed the bracket: before this fix, the next scoring pass re-derived seeds from the live ladder of
 * active members and either threw once a FINAL final no longer matched them, or stopped seeding when a
 * finalist's membership ended. Either way the league never reached COMPLETE.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const provider = vi.hoisted(() => ({
  aflRound: 5,
  goalsByPlayer: {} as Record<string, number>,
}));
vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatches: vi.fn().mockResolvedValue([]),
  getRoundMatchesResult: vi.fn(() =>
    Promise.resolve({
      ok: true,
      matches: [{ match_uid: 'afl-1', status: 'final', home_team: 'GWS', away_team: 'Geelong' }],
    })
  ),
  getRoundPlayerStatsResult: vi.fn(() =>
    Promise.resolve({
      ok: true,
      stats: Object.entries(provider.goalsByPlayer).map(([playerId, goals]) => ({
        player_uid: playerId,
        round_number: provider.aflRound,
        status: 'final',
        stats: { minutes: 80, goals },
      })),
    })
  ),
}));

import { prisma } from '@/lib/prisma';
import { recalculateLeagueRoundMatchups } from '@/server/leagues/matchupReadModel';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const LEAGUE = 'int-frozen-seeds-league';
const SETTINGS = 'int-frozen-seeds-settings';
const SEASON = 'int-frozen-seeds-2026';
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((key) => `int-frozen-seeds-m-${key}`);
const MEMBERS = [A, B, C, D];
const USERS = MEMBERS.map((id) => `${id}-user`);
const PLAYERS = MEMBERS.map((id) => `${id}-player`);
const playerOf = (memberId: string) => PLAYERS[MEMBERS.indexOf(memberId)];

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS,
    settingsIds: [SETTINGS],
    userIds: USERS,
  });

// Round 1 is the whole regular season; round 2 holds the semi-finals and round 3 the grand final.
const ROUNDS = [
  {
    round: 1,
    phase: 'REGULAR',
    matchups: [
      { home: A, away: B },
      { home: C, away: D },
    ],
  },
  { round: 2, phase: 'FINALS', matchups: [{ bracketKey: 'SF_1_V_4' }, { bracketKey: 'SF_2_V_3' }] },
  { round: 3, phase: 'FINALS', matchups: [{ bracketKey: 'GF' }] },
] as const;

async function seedLeague(): Promise<void> {
  await removeFixture();
  for (const id of USERS) {
    await prisma.user.create({
      data: { id, email: `${id}@statly.local`, passwordHash: 'x', displayName: id },
    });
  }
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 1,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 120,
      draftType: 'SNAKE',
      pickOrder: 'MANUAL',
      waiverRule: 'ROLLING',
      timeZone: 'Australia/Melbourne',
      locked: false,
      competitionRulesVersion: 1,
      competitionStatus: 'ACTIVE',
      competitionRulesJson: { finalsTeams: 4, regularSeasonRounds: 1 },
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Frozen finals seeds',
      inviteCode: 'INTFRZS',
      ownerId: USERS[0],
      settingsId: SETTINGS,
      categoriesJson: ['goals'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2026 season', year: 2026 },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  for (const [index, id] of MEMBERS.entries()) {
    await prisma.leagueMember.create({
      data: {
        id,
        leagueId: LEAGUE,
        userId: USERS[index],
        role: index === 0 ? 'OWNER' : 'MANAGER',
        teamName: id,
      },
    });
    await prisma.player.create({
      data: { id: PLAYERS[index], name: PLAYERS[index], club: 'GWS', position: 'MID' },
    });
    for (const { round } of ROUNDS) {
      await prisma.leagueLineup.create({
        data: {
          leagueId: LEAGUE,
          seasonId: SEASON,
          memberId: id,
          round,
          players: { create: { playerId: PLAYERS[index], slot: 'MID', slotIndex: 0 } },
        },
      });
    }
  }
  for (const { round, phase, matchups } of ROUNDS) {
    const competitionRound = await prisma.leagueCompetitionRound.create({
      data: {
        leagueId: LEAGUE,
        seasonId: SEASON,
        fixtureVersion: 1,
        round,
        aflRound: round + 4,
        phase,
        status: 'SCHEDULED',
        publishedAt: new Date('2026-02-01T00:00:00.000Z'),
      },
    });
    for (const matchup of matchups) {
      await prisma.leagueMatchup.create({
        data: {
          leagueId: LEAGUE,
          round,
          fixtureVersion: 1,
          competitionRoundId: competitionRound.id,
          phase,
          ...('bracketKey' in matchup
            ? { bracketKey: matchup.bracketKey }
            : { homeMemberId: matchup.home, awayMemberId: matchup.away }),
        },
      });
    }
  }
}

function score(round: number, goals: Record<string, number>) {
  provider.aflRound = round + 4;
  provider.goalsByPlayer = Object.fromEntries(
    Object.entries(goals).map(([memberId, value]) => [playerOf(memberId), value])
  );
  return recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round, actorMemberId: A });
}

const fixture = async (bracketKey: string) =>
  prisma.leagueMatchup.findFirstOrThrow({
    where: { leagueId: LEAGUE, bracketKey },
    select: { homeMemberId: true, awayMemberId: true, status: true },
  });

const seasonStatus = async () =>
  (await prisma.leagueSettings.findUniqueOrThrow({ where: { id: SETTINGS } })).competitionStatus;

// A beats B and C beats D, so the ladder is A, C, D, B (wins, then total goals).
const REGULAR_SEASON = { [A]: 5, [B]: 1, [C]: 3, [D]: 2 };
// The corrected result has D beating C, which would swap seeds 2 and 3: A, D, C, B.
const CORRECTED_REGULAR_SEASON = { [A]: 5, [B]: 1, [C]: 2, [D]: 3 };
// The higher seed wins each final.
const FINALS = { [A]: 5, [B]: 1, [C]: 3, [D]: 2 };

describe('finals seeds are fixed when the regular season ends', () => {
  beforeEach(async () => {
    await seedLeague();
    await expect(score(1, REGULAR_SEASON)).resolves.toMatchObject({ status: 'FINAL' });
    await expect(fixture('SF_1_V_4')).resolves.toMatchObject({ homeMemberId: A, awayMemberId: B });
    await expect(fixture('SF_2_V_3')).resolves.toMatchObject({ homeMemberId: C, awayMemberId: D });
  });

  afterAll(removeFixture);

  it('keeps the seeds when a regular round is re-scored, so finals run to COMPLETE', async () => {
    await expect(score(1, CORRECTED_REGULAR_SEASON)).resolves.toMatchObject({ status: 'FINAL' });
    await expect(score(2, FINALS)).resolves.toMatchObject({ status: 'FINAL' });

    await expect(fixture('GF')).resolves.toMatchObject({ homeMemberId: A, awayMemberId: C });
    // A re-score once a final is FINAL used to throw after the scores had committed.
    await expect(score(1, CORRECTED_REGULAR_SEASON)).resolves.toMatchObject({ status: 'FINAL' });
    await expect(score(3, FINALS)).resolves.toMatchObject({ status: 'FINAL' });

    await expect(fixture('GF')).resolves.toMatchObject({ status: 'FINAL' });
    await expect(seasonStatus()).resolves.toBe('COMPLETE');
  });

  it('leaves the bracket alone when the recorded seeds cannot be read', async () => {
    await prisma.leagueCompetitionAudit.updateMany({
      where: { leagueId: LEAGUE, eventType: 'FINALS_RESEEDED' },
      data: { payloadJson: { fixtureVersion: 1, seeds: { damaged: true } } },
    });

    // The ladder is now A, D, C, B, so going by it would send D through from a drawn C v D.
    await expect(score(1, CORRECTED_REGULAR_SEASON)).resolves.toMatchObject({ status: 'FINAL' });
    await expect(score(2, { ...FINALS, [D]: FINALS[C] })).resolves.toMatchObject({
      status: 'FINAL',
    });

    await expect(fixture('GF')).resolves.toMatchObject({ homeMemberId: null, awayMemberId: null });
  });

  it('keeps a finalist whose membership ended in their seed, and gives the opponent a walkover', async () => {
    await prisma.leagueMember.update({
      where: { id: C },
      data: { isActive: false, status: 'REMOVED', leftAt: new Date() },
    });

    // C would have won on goals.
    await expect(score(2, FINALS)).resolves.toMatchObject({ status: 'FINAL' });
    await expect(fixture('SF_2_V_3')).resolves.toMatchObject({ homeMemberId: C, awayMemberId: D });
    await expect(fixture('GF')).resolves.toMatchObject({ homeMemberId: A, awayMemberId: D });
    await expect(score(1, REGULAR_SEASON)).resolves.toMatchObject({ status: 'FINAL' });
    await expect(score(3, FINALS)).resolves.toMatchObject({ status: 'FINAL' });

    await expect(seasonStatus()).resolves.toBe('COMPLETE');
  });
});
