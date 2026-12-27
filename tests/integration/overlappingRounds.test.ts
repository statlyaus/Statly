/**
 * A postponed AFL match keeps its round, so fantasy round 1 stays open behind rounds 2 and 3. While it
 * waits, a player still counts for one team only, his points from a finished match stay with the team
 * he played it for, and only the postponed match itself holds anyone in place.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { executeBite } from '@/server/leagues/bloodsuckerBites';
import { ensureDefaultLineups } from '@/server/leagues/defaultLineups';
import { saveMemberLineup } from '@/server/leagues/lineupService';
import { findPlayersLockedForMove } from '@/server/leagues/playerMoveLock';
import { createLeagueTrade, executeLeagueTradeAction } from '@/server/leagues/trades/tradeService';
import { addFreeAgentToRoster } from '@/server/rosters/freeAgentAdd';
import {
  PrismaWaiverClaimStore,
  WaiverProcessingService,
} from '@/server/waivers/WaiverProcessingService';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-overlap';
const LEAGUE = `${P}-league`;
const SETTINGS = `${P}-settings`;
const SEASON = `${P}-season`;
const YEAR = 2094;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Thursday 1 April 2094, 7.30 pm in Melbourne: the first bounce of round 1. */
const ROUND_1 = new Date('2094-04-01T08:30:00.000Z');
const ROUND_2 = new Date(ROUND_1.getTime() + 7 * DAY);
const ROUND_3 = new Date(ROUND_1.getTime() + 14 * DAY);
/** Carlton v Richmond of round 1, moved to the Tuesday before round 3. */
const POSTPONED = new Date(ROUND_2.getTime() + 5 * DAY);
const BETWEEN_ROUNDS = new Date(ROUND_2.getTime() + 4 * DAY);
const DURING_POSTPONED = new Date(POSTPONED.getTime() + HOUR);

const [ANA, BEN, CAT] = ['ana', 'ben', 'cat'].map((name) => `${P}-${name}`) as [
  string,
  string,
  string,
];
const userOf = (memberId: string) => `${memberId}-user`;
const id = (key: string) => `${P}-p-${key}`;
// Geelong played Hawthorn on the Thursday of round 1; Carlton and Richmond are still waiting.
const PLAYERS = {
  anaPlayed: 'Geelong',
  anaWaiting: 'Carlton',
  benPlayed: 'Hawthorn',
  benWaiting: 'Richmond',
  catPlayed: 'Geelong',
  catWaiting: 'Carlton',
  freePlayed: 'Geelong',
};
const OWNERS: Record<string, string> = {
  anaPlayed: ANA,
  anaWaiting: ANA,
  benPlayed: BEN,
  benWaiting: BEN,
  catPlayed: CAT,
  catWaiting: CAT,
};
const matchUid = (round: number, home: string) => `${P}-R${round}-${home}`;

async function removeFixture() {
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: Object.keys(PLAYERS).map(id),
    settingsIds: [SETTINGS],
    userIds: [ANA, BEN, CAT].map(userOf),
  });
  await prisma.aflMatch.deleteMany({ where: { season: YEAR, matchUid: { startsWith: P } } });
}

const at = (now: Date) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  return now;
};

async function setLineup(memberId: string, round: number, keys: string[]) {
  await prisma.leagueLineup.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      memberId,
      round,
      players: {
        create: keys.map((key, slotIndex) => ({ playerId: id(key), slot: 'MID', slotIndex })),
      },
    },
  });
}

const setRoundStatus = (round: number, status: 'SCHEDULED' | 'FINAL') =>
  prisma.leagueCompetitionRound.updateMany({
    where: { leagueId: LEAGUE, round },
    data: { status },
  });

async function seed(lockPolicy: 'INDIVIDUAL_GAME_START' | 'THURSDAY_7PM_AEST') {
  await removeFixture();
  await prisma.user.createMany({
    data: [ANA, BEN, CAT].map((memberId) => ({
      id: userOf(memberId),
      email: `${memberId}@statly.local`,
      passwordHash: 'x',
      displayName: memberId,
    })),
  });
  await prisma.player.createMany({
    data: Object.entries(PLAYERS).map(([key, club]) => ({
      id: id(key),
      name: key,
      club,
      position: 'MID',
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 4,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 60,
      draftType: 'SNAKE',
      waiverRule: 'ROLLING',
      competitionRulesVersion: 1,
      competitionStatus: 'ACTIVE',
      competitionRulesJson: { lockPolicy, interchangeSlots: 1 },
      lineupSlotsJson: { DEF: 1, MID: 3, RUC: 1, FWD: 1, UTIL: 1 },
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Overlapping rounds',
      inviteCode: 'INTOVERLAP',
      ownerId: userOf(ANA),
      settingsId: SETTINGS,
      categoriesJson: ['goals'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2094 season', year: YEAR },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  await prisma.leagueMember.createMany({
    data: [ANA, BEN, CAT].map((memberId) => ({
      id: memberId,
      leagueId: LEAGUE,
      userId: userOf(memberId),
      role: memberId === ANA ? ('OWNER' as const) : ('MANAGER' as const),
      teamName: memberId,
    })),
  });
  await prisma.draft.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      status: 'COMPLETED',
      totalPicks: 6,
      completedAt: new Date(ROUND_1.getTime() - 30 * DAY),
    },
  });
  await prisma.leagueRosterPlayer.createMany({
    data: Object.entries(OWNERS).map(([key, memberId]) => ({
      leagueId: LEAGUE,
      memberId,
      playerId: id(key),
      acquiredAt: new Date(ROUND_1.getTime() - 30 * DAY),
    })),
  });
  await prisma.leagueCompetitionRound.createMany({
    data: [ROUND_1, ROUND_2, ROUND_3].map((startsAt, index) => ({
      leagueId: LEAGUE,
      seasonId: SEASON,
      fixtureVersion: 1,
      round: index + 1,
      aflRound: index + 1,
      status: index === 1 ? ('FINAL' as const) : ('SCHEDULED' as const),
      startsAt,
    })),
  });
  const matches: Array<[number, string, string, Date]> = [
    [1, 'Geelong', 'Hawthorn', ROUND_1],
    [1, 'Carlton', 'Richmond', POSTPONED],
    [2, 'Geelong', 'Carlton', ROUND_2],
    [2, 'Hawthorn', 'Richmond', new Date(ROUND_2.getTime() + DAY)],
    [3, 'Geelong', 'Richmond', ROUND_3],
    [3, 'Hawthorn', 'Carlton', new Date(ROUND_3.getTime() + DAY)],
  ];
  await prisma.aflMatch.createMany({
    data: matches.map(([roundNumber, homeTeam, awayTeam, startTimeUtc]) => ({
      matchUid: matchUid(roundNumber, homeTeam),
      season: YEAR,
      roundNumber,
      homeTeam,
      awayTeam,
      venue: 'M.C.G.',
      startTimeUtc,
      status: 'scheduled',
      confirmedByeTeamsJson: [],
    })),
  });
}

async function trade(
  [from, give]: [string, string],
  [to, get]: [string, string],
  now: Date
): Promise<string> {
  const offer = await createLeagueTrade(
    LEAGUE,
    userOf(from),
    {
      recipientMemberId: to,
      sendingPlayerIds: [id(give)],
      receivingPlayerIds: [id(get)],
      idempotencyKey: `${P}-offer-${give}-${get}`,
    },
    now
  );
  const done = await executeLeagueTradeAction(
    LEAGUE,
    userOf(to),
    offer.threadId,
    {
      action: 'accept',
      expectedVersion: offer.version,
      idempotencyKey: `${P}-accept-${give}-${get}`,
    },
    now
  );
  return done.status;
}

const save = (memberId: string, round: number, players: Array<[string, number]>) =>
  saveMemberLineup({
    leagueId: LEAGUE,
    memberId,
    round,
    players: players.map(([key, slotIndex]) => ({ playerId: id(key), slot: 'MID', slotIndex })),
  });

/** `MID0:anaPlayed` for each row of a member's line-up, in slot order. */
const rows = async (memberId: string, round: number) =>
  (
    await prisma.leagueLineupPlayer.findMany({
      where: { lineup: { leagueId: LEAGUE, memberId, round } },
      orderBy: [{ slot: 'asc' }, { slotIndex: 'asc' }],
    })
  ).map((row) => `${row.slot}${row.slotIndex}:${row.playerId.slice(id('').length)}`);

const lockedNames = async (now: Date) => {
  const lock = await findPlayersLockedForMove({
    leagueId: LEAGUE,
    playerIds: Object.keys(OWNERS).map(id),
    now,
  });
  if (!lock.ok) throw new Error(lock.error);
  return lock.lockedPlayers.map((player) => player.name).sort();
};

describe('a postponed match that leaves round 1 open behind later rounds', () => {
  beforeEach(async () => {
    vi.useRealTimers();
    await seed('INDIVIDUAL_GAME_START');
    await setLineup(ANA, 1, ['anaPlayed', 'anaWaiting']);
    await setLineup(BEN, 1, ['benPlayed', 'benWaiting']);
  });
  afterAll(async () => {
    vi.useRealTimers();
    await removeFixture();
  });

  it('locks nobody between rounds, and only the postponed match while it is played', async () => {
    await expect(lockedNames(BETWEEN_ROUNDS)).resolves.toEqual([]);
    await expect(lockedNames(DURING_POSTPONED)).resolves.toEqual([
      'anaWaiting',
      'benWaiting',
      'catWaiting',
    ]);
    // Round 3 is under way and round 1 is still not final: its Thursday game holds Geelong and
    // Richmond, and nothing older holds anyone.
    await expect(lockedNames(new Date(ROUND_3.getTime() + HOUR))).resolves.toEqual([
      'anaPlayed',
      'benWaiting',
      'catPlayed',
    ]);
  });

  it('keeps the points of a finished match with the team that traded the player away', async () => {
    at(BETWEEN_ROUNDS);
    await expect(trade([ANA, 'anaPlayed'], [BEN, 'benPlayed'], BETWEEN_ROUNDS)).resolves.toBe(
      'COMPLETED'
    );
    expect(await rows(ANA, 1)).toEqual(['MID0:anaPlayed', 'MID1:anaWaiting']);
    expect(await rows(BEN, 1)).toEqual(['MID0:benPlayed', 'MID1:benWaiting']);
    await expect(
      save(BEN, 1, [
        ['benWaiting', 1],
        ['anaPlayed', 2],
      ])
    ).resolves.toMatchObject({
      ok: false,
      code: 'INVALID_LINEUP',
    });
  });

  it('lets a coach save around a departed player who has already played for him', async () => {
    at(BETWEEN_ROUNDS);
    await trade([ANA, 'anaPlayed'], [BEN, 'benPlayed'], BETWEEN_ROUNDS);

    await expect(save(BEN, 1, [['benWaiting', 0]])).resolves.toEqual({
      ok: false,
      code: 'INVALID_LINEUP',
      errors: [
        'benPlayed played for your team this round before leaving your squad, so that spot stays taken.',
      ],
    });
    // The page sends him back where he is; leaving him out is fine too. Either way he stays.
    await expect(
      save(BEN, 1, [
        ['benPlayed', 0],
        ['benWaiting', 2],
      ])
    ).resolves.toMatchObject({ ok: true });
    expect(await rows(BEN, 1)).toEqual(['MID0:benPlayed', 'MID2:benWaiting']);
    await expect(save(BEN, 1, [['benWaiting', 1]])).resolves.toMatchObject({ ok: true });
    expect(await rows(BEN, 1)).toEqual(['MID0:benPlayed', 'MID1:benWaiting']);
  });

  it('moves a player of the postponed match to his new team when he is traded before it', async () => {
    at(BETWEEN_ROUNDS);
    // The match was moved after its first start time had passed, so his row carries an old stamp.
    await prisma.leagueLineupPlayer.updateMany({
      where: { playerId: id('anaWaiting') },
      data: { lockedAt: new Date(ROUND_1.getTime() + 2 * DAY) },
    });
    await trade([ANA, 'anaWaiting'], [BEN, 'benWaiting'], BETWEEN_ROUNDS);
    expect(await rows(ANA, 1)).toEqual(['MID0:anaPlayed']);
    expect(await rows(BEN, 1)).toEqual(['MID0:benPlayed']);
    await expect(
      save(BEN, 1, [
        ['benPlayed', 0],
        ['anaWaiting', 1],
      ])
    ).resolves.toMatchObject({ ok: true });
    expect(await rows(BEN, 1)).toEqual(['MID0:benPlayed', 'MID1:anaWaiting']);
  });

  it('takes a traded player out of the current round when his match was put back that week', async () => {
    const now = at(new Date(ROUND_3.getTime() + HOUR));
    await setLineup(ANA, 3, ['anaPlayed', 'anaWaiting']);
    // Stamped at the first start time, before the match was moved to the next day.
    await prisma.leagueLineupPlayer.updateMany({
      where: { playerId: id('anaWaiting'), lineup: { round: 3 } },
      data: { lockedAt: ROUND_3 },
    });

    await trade([ANA, 'anaWaiting'], [BEN, 'benPlayed'], now);

    expect(await rows(ANA, 3)).toEqual(['MID0:anaPlayed']);
  });

  it('refuses to trade a player during his postponed match', async () => {
    at(DURING_POSTPONED);
    await expect(
      trade([ANA, 'anaWaiting'], [BEN, 'benPlayed'], DURING_POSTPONED)
    ).rejects.toMatchObject({ code: 'PLAYER_LOCKED' });
    await expect(trade([ANA, 'anaPlayed'], [BEN, 'benPlayed'], DURING_POSTPONED)).resolves.toBe(
      'COMPLETED'
    );
  });

  it('refuses a player another team still has in its lineup for the round', async () => {
    at(BETWEEN_ROUNDS);
    await prisma.leagueRosterPlayer.updateMany({
      where: { leagueId: LEAGUE, playerId: id('anaWaiting') },
      data: { memberId: BEN, acquiredBy: 'TRADE', acquiredAt: BETWEEN_ROUNDS },
    });
    await expect(
      save(BEN, 1, [
        ['benPlayed', 0],
        ['anaWaiting', 1],
      ])
    ).resolves.toEqual({
      ok: false,
      code: 'INVALID_LINEUP',
      errors: ["anaWaiting is in another team's lineup for this round, so pick someone else."],
    });
    expect(await rows(BEN, 1)).toEqual(['MID0:benPlayed', 'MID1:benWaiting']);
  });

  it('settles a claim between rounds and leaves the dropped player his finished match', async () => {
    at(BETWEEN_ROUNDS);
    const store = new PrismaWaiverClaimStore(prisma);
    await store.submitClaim({
      leagueId: LEAGUE,
      userId: userOf(ANA),
      teamId: ANA,
      playerId: id('freePlayed'),
      dropPlayerId: id('anaPlayed'),
      priority: 1,
      waiverSettings: { system: 'PRIORITY' },
    });
    await prisma.teamAction.updateMany({
      where: { leagueId: LEAGUE, actionType: 'WAIVER_CLAIM' },
      data: { processingAt: new Date(BETWEEN_ROUNDS.getTime() - HOUR) },
    });
    const run = await new WaiverProcessingService(prisma, store).processLeague({
      leagueId: LEAGUE,
    });
    expect(run).toMatchObject({ results: [{ status: 'SUCCESSFUL' }] });
    expect(await rows(ANA, 1)).toEqual(['MID0:anaPlayed', 'MID1:anaWaiting']);
    await expect(
      save(ANA, 1, [
        ['anaPlayed', 0],
        ['anaWaiting', 1],
        ['freePlayed', 2],
      ])
    ).resolves.toMatchObject({ ok: false, code: 'INVALID_LINEUP' });
  });

  it('gives a coach with no saved team nobody who joined after his own game started', async () => {
    at(BETWEEN_ROUNDS);
    await addFreeAgentToRoster(prisma, {
      leagueId: LEAGUE,
      userId: userOf(CAT),
      playerId: id('freePlayed'),
      playerAliasIds: [],
      now: BETWEEN_ROUNDS,
    });
    await expect(
      ensureDefaultLineups({ leagueId: LEAGUE, round: 1, memberIds: [CAT], now: BETWEEN_ROUNDS })
    ).resolves.toBe(1);
    const team = (await rows(CAT, 1)).join();
    expect(team).toContain('catPlayed');
    expect(team).toContain('catWaiting');
    expect(team).not.toContain('freePlayed');
  });

  describe('with a bite waiting', () => {
    const NEXT_ROUND = 3;
    let biteId = '';
    beforeEach(async () => {
      await prisma.leagueSettings.update({
        where: { id: SETTINGS },
        data: { leagueFormat: 'BLOODSUCKER', bloodsuckerMemberId: ANA },
      });
      const round = await prisma.leagueCompetitionRound.findFirstOrThrow({
        where: { leagueId: LEAGUE, round: 2 },
      });
      const matchup = await prisma.leagueMatchup.create({
        data: {
          leagueId: LEAGUE,
          round: 2,
          fixtureVersion: 1,
          competitionRoundId: round.id,
          homeMemberId: ANA,
          awayMemberId: BEN,
          status: 'FINAL',
          winnerMemberId: ANA,
        },
      });
      biteId = (
        await prisma.leagueBite.create({
          data: {
            leagueId: LEAGUE,
            seasonId: SEASON,
            roundId: round.id,
            round: 2,
            matchupId: matchup.id,
            bloodsuckerMemberId: ANA,
            victimMemberId: BEN,
            grantedWinnerMemberId: ANA,
            opensAt: new Date(ROUND_2.getTime() + 3 * DAY),
            deadlineAt: new Date(ROUND_3.getTime() - HOUR),
          },
        })
      ).id;
      await setLineup(ANA, NEXT_ROUND, ['anaPlayed', 'anaWaiting']);
      await setLineup(BEN, NEXT_ROUND, ['benPlayed', 'benWaiting']);
    });
    const bite = (now: Date) =>
      executeBite({
        leagueId: LEAGUE,
        biteId,
        userId: userOf(ANA),
        body: { takenPlayerId: id('benWaiting'), returnedPlayerId: id('anaPlayed') },
        now: at(now),
      });

    it('bites while the postponed match waits, and puts nobody into the older round', async () => {
      await expect(bite(BETWEEN_ROUNDS)).resolves.toMatchObject({ status: 'EXECUTED' });
      expect(await rows(ANA, 1)).toEqual(['MID0:anaPlayed', 'MID1:anaWaiting']);
      expect(await rows(BEN, 1)).toEqual(['MID0:benPlayed']);
      expect(await rows(ANA, NEXT_ROUND)).toEqual(['MID0:benWaiting', 'MID1:anaWaiting']);
      expect(await rows(BEN, NEXT_ROUND)).toEqual(['MID0:benPlayed', 'MID1:anaPlayed']);
    });

    it('holds the bite while the postponed match is under way', async () => {
      await expect(bite(DURING_POSTPONED)).rejects.toMatchObject({ code: 'ROUND_IN_PROGRESS' });
      expect(await rows(BEN, 1)).toEqual(['MID0:benPlayed', 'MID1:benWaiting']);
    });
  });
});

describe('a league that locks every player on Thursday', () => {
  afterAll(async () => {
    vi.useRealTimers();
    await removeFixture();
  });

  it('keeps a traded player in the older round his old team had locked him into', async () => {
    vi.useRealTimers();
    await seed('THURSDAY_7PM_AEST');
    await setLineup(ANA, 1, ['anaPlayed', 'anaWaiting']);
    at(BETWEEN_ROUNDS);
    await expect(trade([ANA, 'anaWaiting'], [BEN, 'benWaiting'], BETWEEN_ROUNDS)).resolves.toBe(
      'COMPLETED'
    );
    expect(await rows(ANA, 1)).toEqual(['MID0:anaPlayed', 'MID1:anaWaiting']);
    await ensureDefaultLineups({
      leagueId: LEAGUE,
      round: 1,
      memberIds: [BEN],
      now: BETWEEN_ROUNDS,
    });
    expect((await rows(BEN, 1)).join()).not.toContain('anaWaiting');
  });

  it('leaves the player with the team that had him when the round locked, not the first bounce', async () => {
    vi.useRealTimers();
    await seed('THURSDAY_7PM_AEST');
    await setRoundStatus(2, 'SCHEDULED');
    await setLineup(ANA, 1, ['anaPlayed', 'anaWaiting']);
    // Thursday 7.10 pm: locked at 7 pm, first bounce at 7.30 pm. Ben has never saved a team.
    const afterLock = at(new Date(ROUND_1.getTime() - 20 * 60 * 1000));
    await expect(trade([ANA, 'anaPlayed'], [BEN, 'benPlayed'], afterLock)).resolves.toBe(
      'COMPLETED'
    );
    const firstRun = at(new Date(ROUND_1.getTime() + HOUR));
    await ensureDefaultLineups({
      leagueId: LEAGUE,
      round: 1,
      memberIds: [ANA, BEN],
      now: firstRun,
    });
    expect(await rows(ANA, 1)).toEqual(['MID0:anaPlayed', 'MID1:anaWaiting']);
    const team = (await rows(BEN, 1)).join();
    expect(team).toContain('benWaiting');
    expect(team).not.toContain('anaPlayed');
  });
});
