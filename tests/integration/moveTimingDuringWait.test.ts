/**
 * A round that locks, or an AFL match that starts, while a roster move waits for the League row. The
 * move read the timing before the wait, so once it holds the row it must refuse rather than take a
 * player out of a lineup his old team can no longer change. A second connection holds the row, as
 * round scoring does.
 */
import type { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ userId: '' }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: vi.fn(async () => auth.userId) }));
vi.mock('@/lib/leagueMembership', () => ({
  verifyLeagueMembership: vi.fn().mockResolvedValue({ isMember: true }),
}));

import { POST } from '@/app/api/leagues/[id]/actions/[userId]/route';
import { prisma } from '@/lib/prisma';
import { autoBite } from '@/server/leagues/bloodsuckerAutoBite';
import { commissionerBiteAction, executeBite } from '@/server/leagues/bloodsuckerBites';
import {
  createLeagueTrade,
  executeLeagueTradeAction,
  processDueLeagueTrades,
} from '@/server/leagues/trades/tradeService';
import { addFreeAgentToRoster } from '@/server/rosters/freeAgentAdd';
import {
  PrismaWaiverClaimStore,
  WaiverProcessingService,
} from '@/server/waivers/WaiverProcessingService';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-bounce';
const LEAGUE = `${P}-league`;
const SETTINGS = `${P}-settings`;
const SEASON = `${P}-season`;
const YEAR = 2093;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const EXPIRED = 'Nobody moved: the round just locked or a match just started. Try again.';

/** Thursday 19 March 2093, 7.30 pm in Sydney. */
const ROUND_1 = new Date('2093-03-19T08:30:00.000Z');
const ROUND_2 = new Date(ROUND_1.getTime() + 7 * DAY);
/** 7 pm Sydney time, half an hour before round 2 starts. */
const THURSDAY_LOCK = new Date(ROUND_2.getTime() - HOUR / 2);
/** Carlton v Richmond of round 2, the day after the round's first match. */
const SATURDAY = new Date(ROUND_2.getTime() + DAY);
const before = (start: Date) => new Date(start.getTime() - 1000);
const after = (start: Date) => new Date(start.getTime() + 1000);

const ANA = `${P}-ana`;
const BEN = `${P}-ben`;
/** A commissioner with no players, so he can approve a trade or change a bite of the other two. */
const CAT = `${P}-cat`;
const userOf = (memberId: string) => `${memberId}-user`;
const id = (key: string) => `${P}-p-${key}`;
const CLUBS = {
  anaSaturday: 'Carlton',
  anaSunday: 'Sydney',
  benSaturday: 'Richmond',
  benSunday: 'Essendon',
  freeSaturday: 'Carlton',
  freeSunday: 'Sydney',
};

async function removeFixture() {
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: Object.keys(CLUBS).map(id),
    settingsIds: [SETTINGS],
    userIds: [ANA, BEN, CAT].map(userOf),
  });
  await prisma.aflMatch.deleteMany({ where: { season: YEAR, matchUid: { startsWith: P } } });
}

async function seed() {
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
    data: Object.entries(CLUBS).map(([key, club]) => ({
      id: id(key),
      name: key,
      club,
      position: 'MID',
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 3,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 60,
      draftType: 'SNAKE',
      waiverRule: 'ROLLING',
      competitionRulesVersion: 1,
      competitionStatus: 'ACTIVE',
      competitionRulesJson: { lockPolicy: 'INDIVIDUAL_GAME_START', interchangeSlots: 1 },
      lineupSlotsJson: { DEF: 1, MID: 3, RUC: 1, FWD: 1, UTIL: 1 },
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'First bounce',
      inviteCode: 'INTBOUNCE',
      ownerId: userOf(CAT),
      settingsId: SETTINGS,
      categoriesJson: ['goals'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2093 season', year: YEAR },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  await prisma.leagueMember.createMany({
    data: [ANA, BEN, CAT].map((memberId, index) => ({
      id: memberId,
      // The first waiver order follows the draft order.
      draftSlot: index + 1,
      leagueId: LEAGUE,
      userId: userOf(memberId),
      role: memberId === CAT ? ('OWNER' as const) : ('MANAGER' as const),
      teamName: memberId,
    })),
  });
  await prisma.draft.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      status: 'COMPLETED',
      totalPicks: 4,
      completedAt: new Date(ROUND_1.getTime() - 30 * DAY),
    },
  });
  await prisma.leagueRosterPlayer.createMany({
    data: Object.keys(CLUBS)
      .filter((key) => !key.startsWith('free'))
      .map((key) => ({
        leagueId: LEAGUE,
        memberId: key.startsWith('ana') ? ANA : BEN,
        playerId: id(key),
        acquiredAt: new Date(ROUND_1.getTime() - 30 * DAY),
      })),
  });
  await prisma.leagueCompetitionRound.createMany({
    data: [ROUND_1, ROUND_2].map((startsAt, index) => ({
      leagueId: LEAGUE,
      seasonId: SEASON,
      fixtureVersion: 1,
      round: index + 1,
      aflRound: index + 1,
      status: index === 0 ? ('FINAL' as const) : ('SCHEDULED' as const),
      startsAt,
    })),
  });
  const matches: Array<[string, string, Date]> = [
    ['Geelong', 'Hawthorn', ROUND_2],
    ['Carlton', 'Richmond', SATURDAY],
    ['Sydney', 'Essendon', new Date(SATURDAY.getTime() + DAY)],
  ];
  await prisma.aflMatch.createMany({
    data: matches.map(([homeTeam, awayTeam, startTimeUtc]) => ({
      matchUid: `${P}-R2-${homeTeam}`,
      season: YEAR,
      roundNumber: 2,
      homeTeam,
      awayTeam,
      venue: 'M.C.G.',
      startTimeUtc,
      status: 'scheduled',
      confirmedByeTeamsJson: [],
    })),
  });
  for (const [memberId, key] of [
    [ANA, 'anaSaturday'],
    [BEN, 'benSaturday'],
  ] as const) {
    await prisma.leagueLineup.create({
      data: {
        leagueId: LEAGUE,
        seasonId: SEASON,
        memberId,
        round: 2,
        players: { create: [{ playerId: id(key), slot: 'MID', slotIndex: 0 }] },
      },
    });
  }
}

const setClock = (now: Date) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
};

async function waitForLockWaiter() {
  await vi.waitFor(
    async () => {
      const [row] = await prisma.$queryRaw<{ waiting: bigint }[]>`
        SELECT count(*) AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      expect(Number(row?.waiting ?? 0)).toBeGreaterThan(0);
    },
    { timeout: 4_000, interval: 20 }
  );
}

/** Runs the move while another connection holds the League row, and passes `time` as it waits. */
async function whileWaitingPast<T>(time: Date, move: () => Promise<T>) {
  setClock(before(time));
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let markHeld = () => {};
  const held = new Promise<void>((resolve) => (markHeld = resolve));
  const holder = prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "League" WHERE id = ${LEAGUE} FOR UPDATE`;
      markHeld();
      await released;
    },
    { timeout: 15_000 }
  );
  await held;
  const outcome = move().then(
    (value) => ({ value, error: undefined }),
    (error: unknown) => ({ value: undefined, error })
  );
  try {
    await waitForLockWaiter();
    vi.setSystemTime(after(time));
  } finally {
    release();
    await holder;
  }
  return outcome;
}

const ownerOf = async (key: string) =>
  (
    await prisma.leagueRosterPlayer.findFirst({
      where: { leagueId: LEAGUE, playerId: id(key) },
      select: { memberId: true },
    })
  )?.memberId ?? null;

const lineupOf = async (memberId: string) =>
  (
    await prisma.leagueLineupPlayer.findMany({
      where: { lineup: { leagueId: LEAGUE, memberId, round: 2 } },
      select: { playerId: true },
    })
  ).map((row) => row.playerId);

async function dropSaturdayPlayer() {
  auth.userId = userOf(ANA);
  const response = (await POST(
    new Request(`https://statly.test/api/leagues/${LEAGUE}/actions/${auth.userId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        actionType: 'DROP_PLAYER',
        details: { playerId: id('anaSaturday') },
      }),
    }) as NextRequest,
    { params: Promise.resolve({ id: LEAGUE, userId: auth.userId }) }
  )) as Response;
  return { status: response.status, body: JSON.stringify(await response.json()) };
}

describe('a lock or first bounce that passes while a move waits for the League row', () => {
  beforeEach(async () => {
    vi.useRealTimers();
    await seed();
  });
  afterAll(async () => {
    vi.useRealTimers();
    await removeFixture();
  });

  it('refuses a drop, and the next try gives the usual reason', async () => {
    const { value } = await whileWaitingPast(SATURDAY, dropSaturdayPlayer);
    expect(value?.status).toBe(409);
    expect(value?.body).toContain(EXPIRED);
    expect(await ownerOf('anaSaturday')).toBe(ANA);
    expect(await lineupOf(ANA)).toEqual([id('anaSaturday')]);

    const again = await dropSaturdayPlayer();
    expect(again.status).toBe(409);
    expect(again.body).toContain("anaSaturday's game has started");
  });

  it('refuses a plain add, which waits at its insert', async () => {
    const { error } = await whileWaitingPast(SATURDAY, () =>
      addFreeAgentToRoster(prisma, {
        leagueId: LEAGUE,
        userId: userOf(ANA),
        playerId: id('freeSaturday'),
        playerAliasIds: [],
      })
    );
    expect(error).toMatchObject({ code: 'PLAYER_LOCKED', status: 409, message: EXPIRED });
    expect(await ownerOf('freeSaturday')).toBeNull();
  });

  it('refuses an add and drop, and drops nobody', async () => {
    const { error } = await whileWaitingPast(SATURDAY, () =>
      addFreeAgentToRoster(prisma, {
        leagueId: LEAGUE,
        userId: userOf(ANA),
        playerId: id('freeSunday'),
        playerAliasIds: [],
        drop: { playerId: id('anaSaturday'), playerAliasIds: [] },
      })
    );
    expect(error).toMatchObject({ code: 'PLAYER_LOCKED', status: 409, message: EXPIRED });
    expect(await ownerOf('anaSaturday')).toBe(ANA);
    expect(await lineupOf(ANA)).toEqual([id('anaSaturday')]);
  });

  it('refuses a drop as the round locks, then drops him and leaves the locked lineup alone', async () => {
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: { competitionRulesJson: { lockPolicy: 'THURSDAY_7PM_AEST', interchangeSlots: 1 } },
    });
    const { value } = await whileWaitingPast(THURSDAY_LOCK, dropSaturdayPlayer);
    expect(value?.status).toBe(409);
    expect(value?.body).toContain(EXPIRED);
    expect(await ownerOf('anaSaturday')).toBe(ANA);
    expect(await lineupOf(ANA)).toEqual([id('anaSaturday')]);

    expect((await dropSaturdayPlayer()).status).toBe(200);
    expect(await ownerOf('anaSaturday')).toBeNull();
    expect(await lineupOf(ANA)).toEqual([id('anaSaturday')]);
  });

  it('refuses a drop as a round deadline passes', async () => {
    const deadline = new Date(ROUND_2.getTime() - 3 * HOUR);
    await prisma.leagueCompetitionRound.updateMany({
      where: { leagueId: LEAGUE, round: 2 },
      data: { fallbackLockAt: deadline },
    });
    const { value } = await whileWaitingPast(deadline, dropSaturdayPlayer);
    expect(value?.status).toBe(409);
    expect(await lineupOf(ANA)).toEqual([id('anaSaturday')]);
  });

  it('lets a drop through at the Thursday lock time when players lock one by one', async () => {
    const { value } = await whileWaitingPast(THURSDAY_LOCK, dropSaturdayPlayer);
    expect(value?.status).toBe(200);
    expect(await lineupOf(ANA)).toEqual([]);
  });

  const offerTrade = () => {
    setClock(before(SATURDAY));
    return createLeagueTrade(LEAGUE, userOf(ANA), {
      recipientMemberId: BEN,
      sendingPlayerIds: [id('anaSaturday')],
      receivingPlayerIds: [id('benSunday')],
      idempotencyKey: `${P}-offer`,
    });
  };
  /** An accepted trade in the league's review, whose window ended before the match starts. */
  const tradeInReview = async (tradeReviewMode: 'ADMIN' | 'VETO') => {
    await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { tradeReviewMode } });
    const offer = await offerTrade();
    const accepted = await executeLeagueTradeAction(LEAGUE, userOf(BEN), offer.threadId, {
      action: 'accept',
      expectedVersion: offer.version,
      idempotencyKey: `${P}-accept`,
    });
    expect(accepted.status).toBe(`PENDING_${tradeReviewMode}_REVIEW`);
    return accepted;
  };
  const expectTradeWaiting = async (trade: { threadId: string; status: string }) => {
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: trade.threadId } })
    ).resolves.toMatchObject({ status: trade.status });
    expect(await ownerOf('anaSaturday')).toBe(ANA);
    expect(await lineupOf(ANA)).toEqual([id('anaSaturday')]);
  };

  it('refuses a commissioner approval and leaves the trade in review', async () => {
    const trade = await tradeInReview('ADMIN');
    const { error } = await whileWaitingPast(SATURDAY, () =>
      executeLeagueTradeAction(LEAGUE, userOf(CAT), trade.threadId, {
        action: 'approve',
        expectedVersion: trade.version,
        idempotencyKey: `${P}-approve`,
      })
    );
    expect(error).toMatchObject({ code: 'PLAYER_LOCKED', status: 409, message: EXPIRED });
    await expectTradeWaiting(trade);
  });

  it('leaves a trade whose review has ended for the next trade cron run', async () => {
    const trade = await tradeInReview('VETO');
    await prisma.leagueTradeThread.update({
      where: { id: trade.threadId },
      data: { reviewEndsAt: new Date(SATURDAY.getTime() - HOUR) },
    });
    const { value } = await whileWaitingPast(SATURDAY, () => processDueLeagueTrades());
    expect(value).toBe(0);
    await expectTradeWaiting(trade);
  });

  it('refuses to complete a trade and leaves the offer open', async () => {
    const offer = await offerTrade();
    const { error } = await whileWaitingPast(SATURDAY, () =>
      executeLeagueTradeAction(LEAGUE, userOf(BEN), offer.threadId, {
        action: 'accept',
        expectedVersion: offer.version,
        idempotencyKey: `${P}-accept`,
      })
    );
    expect(error).toMatchObject({ code: 'PLAYER_LOCKED', status: 409, message: EXPIRED });
    expect(await ownerOf('anaSaturday')).toBe(ANA);
    expect(await lineupOf(ANA)).toEqual([id('anaSaturday')]);
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: offer.threadId } })
    ).resolves.toMatchObject({ status: 'OPEN', version: offer.version });
  });

  describe('with a bite waiting', () => {
    let biteId = '';
    beforeEach(async () => {
      await prisma.leagueSettings.update({
        where: { id: SETTINGS },
        data: { leagueFormat: 'BLOODSUCKER', bloodsuckerMemberId: ANA },
      });
      const round = await prisma.leagueCompetitionRound.findFirstOrThrow({
        where: { leagueId: LEAGUE, round: 1 },
      });
      const matchup = await prisma.leagueMatchup.create({
        data: {
          leagueId: LEAGUE,
          round: 1,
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
            round: 1,
            matchupId: matchup.id,
            bloodsuckerMemberId: ANA,
            victimMemberId: BEN,
            grantedWinnerMemberId: ANA,
            opensAt: new Date(ROUND_1.getTime() + 3 * DAY),
            deadlineAt: new Date(ROUND_2.getTime() - HOUR),
          },
        })
      ).id;
    });

    it('refuses a bite', async () => {
      const { error } = await whileWaitingPast(ROUND_2, () =>
        executeBite({
          leagueId: LEAGUE,
          biteId,
          userId: userOf(ANA),
          body: { takenPlayerId: id('benSaturday'), returnedPlayerId: id('anaSunday') },
        })
      );
      expect(error).toMatchObject({
        code: 'MOVE_TIMING_EXPIRED',
        status: 409,
        message: EXPIRED,
      });
      expect(await ownerOf('benSaturday')).toBe(BEN);
    });

    it('leaves an auto-bite waiting for a later sweep', async () => {
      const bite = await prisma.leagueBite.findUniqueOrThrow({ where: { id: biteId } });
      const { value } = await whileWaitingPast(ROUND_2, () =>
        autoBite(
          bite,
          async () => ({ categories: ['goals'], scoreByPlayerId: new Map() }),
          new Date()
        )
      );
      expect(value).toEqual({ kind: 'SKIPPED', reason: 'MOVE_TIMING_EXPIRED' });
      await expect(
        prisma.leagueBite.findUniqueOrThrow({ where: { id: biteId } })
      ).resolves.toMatchObject({ status: 'OPEN', version: bite.version });
      expect(await ownerOf('benSaturday')).toBe(BEN);
      expect(await ownerOf('benSunday')).toBe(BEN);
    });

    it('skips a waiting auto-bite when the sweep reached it after the first bounce', async () => {
      const bite = await prisma.leagueBite.update({
        where: { id: biteId },
        data: { status: 'WAITING_LOCK' },
      });
      setClock(after(ROUND_2));
      const scores = vi.fn();
      await expect(
        autoBite(bite, scores, before(ROUND_2), before(ROUND_2).getTime())
      ).resolves.toEqual({ kind: 'SKIPPED', reason: 'MOVE_TIMING_EXPIRED' });
      expect(scores).not.toHaveBeenCalled();
    });

    it.each(['redo', 'cancel'] as const)('refuses a commissioner %s of a bite', async (action) => {
      setClock(before(ROUND_2));
      await executeBite({
        leagueId: LEAGUE,
        biteId,
        userId: userOf(ANA),
        body: { takenPlayerId: id('benSaturday'), returnedPlayerId: id('anaSunday') },
      });
      const { error } = await whileWaitingPast(ROUND_2, () =>
        commissionerBiteAction({
          leagueId: LEAGUE,
          biteId,
          userId: userOf(CAT),
          body: {
            action,
            reason: 'Wrong player',
            takenPlayerId: id('benSunday'),
            returnedPlayerId: id('anaSunday'),
          },
        })
      );
      expect(error).toMatchObject({ code: 'MOVE_TIMING_EXPIRED', status: 409, message: EXPIRED });
      expect(await ownerOf('benSaturday')).toBe(ANA);
      expect(await ownerOf('anaSunday')).toBe(BEN);
    });
  });

  describe('for a waiver run', () => {
    const store = new PrismaWaiverClaimStore(prisma);
    const claim = async (memberId: string, priority: number, key: string, dropKey?: string) => {
      setClock(before(SATURDAY));
      const { id: claimId } = await store.submitClaim({
        leagueId: LEAGUE,
        userId: userOf(memberId),
        teamId: memberId,
        playerId: id(key),
        ...(dropKey ? { dropPlayerId: id(dropKey) } : {}),
        priority,
        waiverSettings: { system: 'PRIORITY' },
      });
      await prisma.teamAction.update({
        where: { id: claimId },
        data: { processingAt: new Date(SATURDAY.getTime() - HOUR) },
      });
      return claimId;
    };
    // `processLeague` takes the run's lease on the same row first; settle past it, claim by claim.
    const run = async () => {
      setClock(before(SATURDAY));
      const claims = await store.loadPendingClaims(LEAGUE);
      expect(claims.length).toBeGreaterThan(0);
      return whileWaitingPast(SATURDAY, () =>
        new WaiverProcessingService(prisma, store).processClaims({
          leagueId: LEAGUE,
          waiverSettings: { system: 'PRIORITY' },
          claims,
        })
      );
    };
    const statusOf = async (claimId: string) =>
      (await prisma.teamAction.findUniqueOrThrow({ where: { id: claimId } })).status;

    it('leaves every claim on a player whose match started pending', async () => {
      const first = await claim(ANA, 1, 'freeSaturday');
      const second = await claim(BEN, 2, 'freeSaturday');

      expect((await run()).value).toEqual({ processed: 0, results: [] });
      expect(await ownerOf('freeSaturday')).toBeNull();
      expect([await statusOf(first), await statusOf(second)]).toEqual(['PENDING', 'PENDING']);
    });

    it('fails a claim whose drop player started, and the next claim on the player wins', async () => {
      const failed = await claim(ANA, 1, 'freeSunday', 'anaSaturday');
      const won = await claim(BEN, 2, 'freeSunday');

      expect((await run()).value).toMatchObject({
        results: [
          {
            id: failed,
            status: 'FAILED',
            reason: "anaSaturday's game has started; he can be moved after the round ends.",
          },
          { id: won, status: 'SUCCESSFUL' },
        ],
      });
      expect(await ownerOf('anaSaturday')).toBe(ANA);
      expect(await lineupOf(ANA)).toEqual([id('anaSaturday')]);
    });

    it('keeps the turn of a claim the match does not touch', async () => {
      const first = await claim(ANA, 1, 'freeSunday');
      const second = await claim(BEN, 2, 'freeSunday');

      expect((await run()).value).toMatchObject({
        results: [
          { id: first, status: 'SUCCESSFUL' },
          { id: second, status: 'FAILED', reason: 'Player already owned' },
        ],
      });
      expect(await ownerOf('freeSunday')).toBe(ANA);
    });
  });
});
