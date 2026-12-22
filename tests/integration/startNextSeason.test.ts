/**
 * The owner starts a league's next season: same league, members and settings, empty rosters, and last
 * season left exactly as it was. Two whole seasons are played here through the real draft, publish and
 * scoring code, because the ways this goes wrong (a scoring run or a publish that reaches back into the
 * old season) only show once the new season is under way.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// Runs while a recalculation is reading AFL data, before it takes any lock.
const etlHook = vi.hoisted(() => ({ duringRead: null as null | (() => Promise<unknown>) }));

vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatches: vi.fn().mockResolvedValue([]),
  getRoundMatchesResult: vi.fn(async (season: number, round: number) => {
    const { duringRead } = etlHook;
    etlHook.duringRead = null;
    await duringRead?.();
    return {
      ok: true,
      matches: [
        {
          match_uid: `${season}-${round}`,
          status: 'final',
          home_team: 'GWS',
          away_team: 'Geelong',
        },
      ],
    };
  }),
  getRoundPlayerStatsResult: vi.fn((season: number, round: number) =>
    Promise.resolve({
      ok: true,
      stats: PLAYERS.map((playerId, index) => ({
        player_uid: playerId,
        round_number: round,
        status: 'final',
        // A different result each season, so a score that leaked across would be seen.
        stats: { minutes: 80, goals: (index * (season - 2020)) % 7 },
      })),
    })
  ),
}));

import { prisma } from '@/lib/prisma';
import { findActiveSeasonDraft } from '@/server/draft/activeSeasonDraft';
import { draftRepository } from '@/server/draft/repository/DraftRepository';
import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { ensureLeagueDraftSetupConverged } from '@/server/draft/services/DraftSetupConvergenceService';
import { sweepDueBloodsuckerBites } from '@/server/leagues/bloodsuckerAutoBite';
import { publishCompetition } from '@/server/leagues/competitionService';
import type { CompetitionRules } from '@/server/leagues/competitionRules';
import { ensureDefaultLineups } from '@/server/leagues/defaultLineups';
import { recalculateLeagueRoundMatchups } from '@/server/leagues/matchupReadModel';
import { scoreStartedLeagueRounds } from '@/server/leagues/roundScoringSchedule';
import { startNextSeason } from '@/server/leagues/startNextSeason';
import { processDueLeagueTrades } from '@/server/leagues/trades/tradeService';
import { RosterProjectionService } from '@/server/rosters/RosterProjectionService';
import {
  PrismaWaiverClaimStore,
  WaiverProcessingService,
} from '@/server/waivers/WaiverProcessingService';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-next-season';
const LEAGUE = `${P}-league`;
const SETTINGS = `${P}-settings`;
const LAST_SEASON = `${P}-2026`;
const [OWNER, CO_COMMISSIONER, MANAGER, FOURTH] = ['owner', 'co', 'manager', 'fourth'].map(
  (name) => `${P}-${name}`
);
const OUTSIDER = `${P}-outsider`;
const LEFT = `${P}-left`;
const TEAMS = [OWNER, CO_COMMISSIONER, MANAGER, FOURTH];
const POSITIONS = ['FWD', 'DEF', 'MID', 'RUC', 'MID'];
const ROSTER_SIZE = POSITIONS.length;
const PLAYERS = Array.from(
  { length: TEAMS.length * ROSTER_SIZE },
  (_, index) => `${P}-player-${String(index).padStart(2, '0')}`
);
const memberOf = (userId: string) => `${userId}-member`;

const LAST_ROUND_START = new Date('2026-08-20T09:00:00.000Z');
const NOW = new Date('2026-12-22T00:00:00.000Z');
const NEXT_YEAR = 2027;
const DAY_MS = 24 * 60 * 60 * 1000;

const RULES: CompetitionRules = {
  seasonStartAflRound: 3,
  regularSeasonRounds: 2,
  finalsTeams: 0,
  fixtureGenerationMode: 'AUTOMATIC',
  lockPolicy: 'INDIVIDUAL_GAME_START',
  interchangeSlots: 0,
  standingsTieBreakCategory: 'goals',
  excludedAflRounds: [4],
};

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS,
    settingsIds: [SETTINGS],
    userIds: [...TEAMS, OUTSIDER, LEFT],
  });

async function seedLeague(): Promise<void> {
  await removeFixture();
  await prisma.user.createMany({
    data: [...TEAMS, OUTSIDER, LEFT].map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.player.createMany({
    data: PLAYERS.map((id, index) => ({
      id,
      name: id,
      club: 'GWS',
      // Each round of a four-team snake draft takes four players of one position.
      position: POSITIONS[Math.floor(index / TEAMS.length)]!,
      active: true,
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: ROSTER_SIZE,
      benchSize: 0,
      maxTeams: 8,
      pickSeconds: 120,
      draftType: 'SNAKE',
      pickOrder: 'MANUAL',
      waiverRule: 'ROLLING',
      timeZone: 'Australia/Melbourne',
      lineupSlotsJson: { FWD: 1, DEF: 1, MID: 1, RUC: 1, UTIL: 1 },
      positionLimitsJson: { FWD: 1, DEF: 1, MID: 2, RUC: 1, BENCH: 0 },
      faabBudget: 100,
      tradeDeadline: new Date('2026-07-01T00:00:00.000Z'),
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Next season',
      inviteCode: 'INTNXTS',
      ownerId: OWNER,
      settingsId: SETTINGS,
      categoriesJson: ['goals'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: LAST_SEASON, leagueId: LEAGUE, label: '2026 season', year: 2026 },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: LAST_SEASON } });
  await prisma.leagueMember.createMany({
    data: TEAMS.map((userId, index) => ({
      id: memberOf(userId),
      leagueId: LEAGUE,
      userId,
      role: index === 0 ? ('OWNER' as const) : ('MANAGER' as const),
      isCoCommissioner: userId === CO_COMMISSIONER,
      teamName: userId,
      draftSlot: index + 1,
      joinedAt: new Date('2026-01-01T00:00:00.000Z'),
    })),
  });
  await prisma.leagueMember.create({
    data: {
      id: memberOf(LEFT),
      leagueId: LEAGUE,
      userId: LEFT,
      role: 'MANAGER',
      teamName: 'Left',
      isActive: false,
      status: 'REMOVED',
    },
  });
}

const activeSeasonId = async () =>
  (await prisma.league.findUniqueOrThrow({ where: { id: LEAGUE } })).activeSeasonId!;

/** The active season's rounds in order. An excluded AFL round is one of them, with no matchups. */
const seasonRounds = async () =>
  prisma.leagueCompetitionRound.findMany({
    where: { leagueId: LEAGUE, seasonId: await activeSeasonId() },
    orderBy: { round: 'asc' },
  });

/** Sets up, runs and completes the active season's draft. Returns the draft id. */
async function runDraft(): Promise<string> {
  await ensureLeagueDraftSetupConverged({ prismaClient: prisma, leagueId: LEAGUE });
  const draft = await findActiveSeasonDraft(prisma, LEAGUE, { id: true });
  const draftId = draft!.id;
  const service = new DraftApplicationService(new RosterProjectionService(prisma));
  await service.startDraft({ draftId, actorUserId: OWNER });
  const orders = await prisma.draftOrder.findMany({
    where: { draftId },
    orderBy: { slot: 'asc' },
    select: { member: { select: { userId: true } } },
  });
  const userIds = orders.map((order) => order.member.userId);
  for (const [index, playerId] of PLAYERS.entries()) {
    const round = Math.floor(index / userIds.length);
    const slot = index % userIds.length;
    const actorUserId = userIds[round % 2 === 0 ? slot : userIds.length - 1 - slot]!;
    const { isComplete } = await service.makePick({ draftId, actorUserId, playerId });
    expect(isComplete).toBe(index === PLAYERS.length - 1);
  }
  return draftId;
}

/** Publishes the active season's fixture and gives its rounds start times a week apart. */
async function publishSeason(firstRoundStart: Date, rules?: CompetitionRules): Promise<void> {
  const result = await publishCompetition({
    leagueId: LEAGUE,
    actorMemberId: memberOf(OWNER),
    rules,
  });
  expect(result).toMatchObject({ ok: true });
  const rounds = await seasonRounds();
  for (const [week, { id }] of rounds.entries()) {
    await prisma.leagueCompetitionRound.update({
      where: { id },
      data: { startsAt: new Date(firstRoundStart.getTime() + week * 7 * DAY_MS) },
    });
  }
}

/** Default lineups, then the hourly scoring run, as the scheduler does for a started round. */
async function scoreSeason(now: Date): Promise<void> {
  for (const { round } of await seasonRounds()) {
    await ensureDefaultLineups({ leagueId: LEAGUE, round, memberIds: TEAMS.map(memberOf), now });
  }
  await scoreStartedLeagueRounds(now);
  const settings = await prisma.leagueSettings.findUniqueOrThrow({ where: { id: SETTINGS } });
  expect(settings.competitionStatus).toBe('COMPLETE');
}

async function playLastSeason(): Promise<void> {
  await runDraft();
  await publishSeason(new Date(LAST_ROUND_START.getTime() - 14 * DAY_MS), RULES);
  await scoreSeason(new Date(LAST_ROUND_START.getTime() + 5 * DAY_MS));
}

/** Every row of last season's record, timestamps included. */
async function lastSeasonRecord() {
  const season = { leagueId: LEAGUE, seasonId: LAST_SEASON };
  const orderBy = { id: 'asc' } as const;
  const draft = { draft: { seasonId: LAST_SEASON } };
  const record = {
    seasons: await prisma.leagueSeason.findMany({ where: { id: LAST_SEASON } }),
    drafts: await prisma.draft.findMany({ where: season, orderBy }),
    draftOrders: await prisma.draftOrder.findMany({ where: draft, orderBy }),
    picks: await prisma.pick.findMany({ where: draft, orderBy }),
    rounds: await prisma.leagueCompetitionRound.findMany({ where: season, orderBy }),
    matchups: await prisma.leagueMatchup.findMany({
      where: { competitionRound: { seasonId: LAST_SEASON } },
      orderBy,
    }),
    lineups: await prisma.leagueLineup.findMany({
      where: season,
      orderBy,
      include: { players: { orderBy }, autosubs: { orderBy } },
    }),
    scores: await prisma.leagueMatchupScore.findMany({ where: season, orderBy }),
    playerScores: await prisma.leagueMatchupPlayerScore.findMany({ where: season, orderBy }),
    standings: await prisma.leagueStanding.findMany({ where: season, orderBy }),
    waiverPriorities: await prisma.waiverPriority.findMany({ where: season, orderBy }),
  };
  return JSON.stringify(record);
}

const start = (userId = OWNER, now = NOW, fromSeasonId = LAST_SEASON) =>
  startNextSeason({ leagueId: LEAGUE, userId, fromSeasonId, now });

async function expectRefused(attempt: Promise<unknown>, code: string, status: number) {
  await expect(attempt).rejects.toMatchObject({ code, status });
  expect(await prisma.leagueSeason.count({ where: { leagueId: LEAGUE } })).toBe(1);
  expect(await prisma.leagueRosterPlayer.count({ where: { leagueId: LEAGUE } })).toBe(
    PLAYERS.length
  );
}

/** A pending waiver claim, an open trade and an open bite, all already past their deadlines. */
async function seedOpenBusiness() {
  const claim = await prisma.teamAction.create({
    data: {
      leagueId: LEAGUE,
      seasonId: LAST_SEASON,
      memberId: memberOf(MANAGER),
      actionType: 'WAIVER_CLAIM',
      details: { playerId: PLAYERS[0]!, bidAmount: 5 },
      processingAt: new Date('2026-09-01T00:00:00.000Z'),
      createdAt: new Date('2026-08-30T00:00:00.000Z'),
    },
  });
  const thread = await prisma.leagueTradeThread.create({
    data: {
      leagueId: LEAGUE,
      seasonId: LAST_SEASON,
      memberOneId: memberOf(MANAGER),
      memberTwoId: memberOf(FOURTH),
      status: 'OPEN',
    },
  });
  const offer = await prisma.leagueTradeOffer.create({
    data: {
      threadId: thread.id,
      sequence: 1,
      proposerMemberId: memberOf(MANAGER),
      recipientMemberId: memberOf(FOURTH),
      expiresAt: new Date('2026-09-01T00:00:00.000Z'),
      reviewMode: 'NONE',
      reviewHours: 24,
      vetoThreshold: 2,
    },
  });
  await prisma.leagueTradeThread.update({
    where: { id: thread.id },
    data: { currentOfferId: offer.id },
  });
  const round = await prisma.leagueCompetitionRound.findFirstOrThrow({
    where: { leagueId: LEAGUE, seasonId: LAST_SEASON, round: 3 },
    include: { matchups: true },
  });
  const bite = await prisma.leagueBite.create({
    data: {
      leagueId: LEAGUE,
      seasonId: LAST_SEASON,
      roundId: round.id,
      round: 3,
      matchupId: round.matchups[0]!.id,
      bloodsuckerMemberId: memberOf(MANAGER),
      victimMemberId: memberOf(FOURTH),
      grantedWinnerMemberId: memberOf(MANAGER),
      opensAt: new Date('2026-08-25T00:00:00.000Z'),
      deadlineAt: new Date('2026-08-27T00:00:00.000Z'),
    },
  });
  return { claimId: claim.id, threadId: thread.id, offerId: offer.id, biteId: bite.id };
}

describe('starting the next season', () => {
  beforeEach(async () => {
    await seedLeague();
    await playLastSeason();
  }, 60_000);

  afterAll(async () => {
    await removeFixture();
    await prisma.$disconnect();
  });

  it('plays a whole new season without changing a byte of the last one', async () => {
    const before = await lastSeasonRecord();
    // Not an empty comparison: last season has picks, lineups, scores and standings.
    const parsed = JSON.parse(before) as Record<string, unknown[]>;
    expect(Object.fromEntries(Object.entries(parsed).map(([k, rows]) => [k, rows.length]))).toEqual(
      {
        seasons: 1,
        drafts: 1,
        draftOrders: 4,
        picks: 20,
        rounds: 3,
        matchups: 4,
        lineups: 12,
        scores: 8,
        // Written by No Losers leagues only.
        playerScores: 0,
        standings: 4,
        waiverPriorities: 4,
      }
    );

    const season = await start();
    expect(season.year).toBe(NEXT_YEAR);
    expect(await activeSeasonId()).toBe(season.seasonId);
    expect(await lastSeasonRecord()).toBe(before);

    // Before anything is published, a stray scoring run or recalculation has nothing to score.
    await expect(
      recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: 1 })
    ).resolves.toMatchObject({ recalculated: 0, blocked: 'COMPETITION_NOT_PUBLISHED' });
    await scoreStartedLeagueRounds(NOW);
    expect(await lastSeasonRecord()).toBe(before);

    // Draft setup and the whole new draft.
    const draftId = await runDraft();
    expect(await prisma.draft.findUniqueOrThrow({ where: { id: draftId } })).toMatchObject({
      seasonId: season.seasonId,
      status: 'COMPLETED',
    });
    expect(await lastSeasonRecord()).toBe(before);

    // Publish with the rules the league kept.
    const firstRound = new Date('2027-03-18T08:30:00.000Z');
    await publishSeason(firstRound);
    expect(await lastSeasonRecord()).toBe(before);

    // Default lineups, the scoring run and a commissioner's recalculation.
    await scoreSeason(new Date(firstRound.getTime() + 12 * DAY_MS));
    await expect(
      recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: 1 })
    ).resolves.toMatchObject({ status: 'FINAL' });
    expect(await lastSeasonRecord()).toBe(before);

    const current = { leagueId: LEAGUE, seasonId: season.seasonId };
    expect(await prisma.leagueStanding.count({ where: current })).toBe(4);
    expect(await prisma.leagueMatchupScore.count({ where: current })).toBe(8);
    expect(await prisma.leagueLineup.count({ where: current })).toBe(8);
  }, 120_000);

  it('drops a recalculation that was running when the season changed', async () => {
    const before = await lastSeasonRecord();
    let started = false;
    etlHook.duringRead = async () => {
      await start();
      started = true;
    };

    const result = await recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: 3 });

    expect(started).toBe(true);
    expect(result).toMatchObject({ recalculated: 0, blocked: 'COMPETITION_NOT_PUBLISHED' });
    expect(await lastSeasonRecord()).toBe(before);
    const settings = await prisma.leagueSettings.findUniqueOrThrow({ where: { id: SETTINGS } });
    expect(settings.competitionStatus).toBe('SETUP');
  }, 60_000);

  it('empties rosters, keeps members and settings, and resets only what belongs to a season', async () => {
    await prisma.queueItem.create({
      data: { memberId: memberOf(MANAGER), playerId: PLAYERS[0]!, rank: 1 },
    });
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: {
        leagueFormat: 'BLOODSUCKER',
        bloodsuckerMemberId: memberOf(MANAGER),
        startAt: new Date('2026-02-01T00:00:00.000Z'),
      },
    });
    const before = await prisma.leagueSettings.findUniqueOrThrow({ where: { id: SETTINGS } });
    const members = await prisma.leagueMember.findMany({
      where: { leagueId: LEAGUE },
      orderBy: { id: 'asc' },
    });

    const season = await start();

    expect(await prisma.leagueRosterPlayer.count({ where: { leagueId: LEAGUE } })).toBe(0);
    expect(await prisma.queueItem.count({ where: { member: { leagueId: LEAGUE } } })).toBe(0);
    // Members are untouched, so one who left stays out.
    expect(
      await prisma.leagueMember.findMany({ where: { leagueId: LEAGUE }, orderBy: { id: 'asc' } })
    ).toEqual(members);
    // The rollover makes no draft; the commissioner sets one up next.
    expect(await findActiveSeasonDraft(prisma, LEAGUE, { id: true })).toBeNull();

    const after = await prisma.leagueSettings.findUniqueOrThrow({ where: { id: SETTINGS } });
    expect(after).toEqual({
      ...before,
      competitionStatus: 'SETUP',
      competitionPublishedAt: null,
      scoringSettingsLockedAt: null,
      startAt: null,
      tradeDeadline: null,
      bloodsuckerMemberId: null,
      competitionRulesJson: { ...RULES, seasonStartAflRound: 1, excludedAflRounds: [] },
    });

    const messages = await prisma.socialMessage.findMany({
      where: { leagueId: LEAGUE, relatedEntityType: 'SEASON_STARTED' },
    });
    expect(messages.map((message) => message.seasonId)).toEqual([season.seasonId]);
  }, 60_000);

  it('makes one season when two calls race, and refuses a repeat call', async () => {
    const results = await Promise.allSettled([start(), start()]);

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { code: 'SEASON_ALREADY_STARTED', status: 409 },
    });
    await expect(start()).rejects.toMatchObject({ code: 'SEASON_ALREADY_STARTED', status: 409 });
    // Naming the new season does not help either: it has not been played.
    await expect(start(OWNER, NOW, await activeSeasonId())).rejects.toMatchObject({
      code: 'SEASON_NOT_COMPLETE',
      status: 409,
    });
    expect(await prisma.leagueSeason.count({ where: { leagueId: LEAGUE } })).toBe(2);
  }, 60_000);

  it('refuses everyone but the owner', async () => {
    for (const userId of [MANAGER, CO_COMMISSIONER, OUTSIDER, LEFT]) {
      await expectRefused(start(userId!), 'OWNER_REQUIRED', 403);
    }
    await expect(
      startNextSeason({ leagueId: 'no-such-league', userId: OWNER!, fromSeasonId: LAST_SEASON })
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  }, 60_000);

  it('refuses until the season is complete, drafted, and past its stat-correction window', async () => {
    for (const competitionStatus of ['SETUP', 'PUBLISHED', 'PENDING', 'ACTIVE'] as const) {
      await prisma.leagueSettings.update({
        where: { id: SETTINGS },
        data: { competitionStatus },
      });
      await expectRefused(start(), 'SEASON_NOT_COMPLETE', 409);
    }
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: { competitionStatus: 'COMPLETE' },
    });

    await prisma.draft.updateMany({ where: { leagueId: LEAGUE }, data: { status: 'PAUSED' } });
    await expectRefused(start(), 'DRAFT_NOT_COMPLETE', 409);
    await prisma.draft.updateMany({ where: { leagueId: LEAGUE }, data: { status: 'COMPLETED' } });

    const windowEnds = new Date(LAST_ROUND_START.getTime() + 14 * DAY_MS);
    await expectRefused(
      start(OWNER, new Date(windowEnds.getTime() - 1)),
      'STAT_CORRECTIONS_OPEN',
      409
    );
    await expect(start(OWNER, windowEnds)).resolves.toMatchObject({ year: NEXT_YEAR });
  }, 60_000);

  it('refuses a year the league already has, and changes nothing', async () => {
    await prisma.leagueSeason.create({
      data: { leagueId: LEAGUE, label: '2027 season', year: NEXT_YEAR },
    });

    await expect(start()).rejects.toMatchObject({ code: 'SEASON_YEAR_TAKEN', status: 409 });

    expect(await activeSeasonId()).toBe(LAST_SEASON);
    expect(await prisma.leagueRosterPlayer.count({ where: { leagueId: LEAGUE } })).toBe(
      PLAYERS.length
    );
  }, 60_000);

  it('never auto-starts the new draft from last season’s start time', async () => {
    // Inside the worker's late-start window, so only the reset keeps the draft out of its list.
    const stale = new Date(Date.now() - 60_000);
    await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { startAt: stale } });
    await start();
    await ensureLeagueDraftSetupConverged({ prismaClient: prisma, leagueId: LEAGUE });
    const draft = await findActiveSeasonDraft(prisma, LEAGUE, { id: true, status: true });
    expect(draft).toMatchObject({ status: 'SCHEDULED' });

    const dueDraftIds = async () =>
      (
        await draftRepository.read((client) =>
          draftRepository.listScheduledDraftsDueToStart(client, {
            dueBy: new Date(),
            notBefore: new Date(Date.now() - DAY_MS),
          })
        )
      ).map((candidate) => candidate.draftId);
    expect(await dueDraftIds()).not.toContain(draft!.id);

    // The same draft is due once the commissioner picks a time, so the check above can fail.
    await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { startAt: stale } });
    expect(await dueDraftIds()).toContain(draft!.id);
  }, 60_000);

  it('closes last season’s open claims, trades and bites, and the sweeps leave them alone', async () => {
    const { claimId, threadId, offerId, biteId } = await seedOpenBusiness();
    await start();

    const openBusiness = async () => ({
      claim: await prisma.teamAction.findUniqueOrThrow({ where: { id: claimId } }),
      thread: await prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: threadId } }),
      offer: await prisma.leagueTradeOffer.findUniqueOrThrow({ where: { id: offerId } }),
      bite: await prisma.leagueBite.findUniqueOrThrow({ where: { id: biteId } }),
    });
    const closed = await openBusiness();
    expect(closed).toMatchObject({
      claim: { status: 'CANCELLED' },
      thread: { status: 'EXPIRED' },
      offer: { status: 'EXPIRED' },
      bite: { status: 'CANCELLED', cancelledBy: 'SEASON_ENDED' },
    });
    expect(
      await prisma.leagueTradeEvent.findMany({
        where: { threadId },
        select: { eventType: true, reasonCode: true },
      })
    ).toEqual([{ eventType: 'EXPIRED', reasonCode: 'SEASON_ENDED' }]);

    await processDueLeagueTrades(NOW);
    const bites = await sweepDueBloodsuckerBites(NOW);
    expect([...bites.autoExecutedBiteIds, ...bites.unpairableBiteIds]).not.toContain(biteId);
    const waivers = new WaiverProcessingService(prisma, new PrismaWaiverClaimStore(prisma));
    await waivers.processLeague({ leagueId: LEAGUE, dueBy: NOW });

    expect(await openBusiness()).toEqual(closed);
    expect(await prisma.leagueRosterPlayer.count({ where: { leagueId: LEAGUE } })).toBe(0);
  }, 60_000);

  it('carries over mutes that are still running, and no other chat', async () => {
    const mute = (reason: string, extra: { expiresAt?: Date; revokedAt?: Date }) => ({
      leagueId: LEAGUE,
      seasonId: LAST_SEASON,
      mutedUserId: MANAGER!,
      mutedMemberId: memberOf(MANAGER!),
      createdByUserId: OWNER!,
      createdByMemberId: memberOf(OWNER!),
      reason,
      ...extra,
    });
    await prisma.socialMute.createMany({
      data: [
        mute('open-ended', {}),
        mute('still running', { expiresAt: new Date(NOW.getTime() + DAY_MS) }),
        mute('expired', { expiresAt: new Date(NOW.getTime() - DAY_MS) }),
        mute('revoked', { revokedAt: new Date(NOW.getTime() - DAY_MS) }),
      ],
    });
    const { seasonId } = await start();

    const carried = await prisma.socialMute.findMany({
      where: { leagueId: LEAGUE, seasonId },
      orderBy: { reason: 'asc' },
      select: { reason: true, mutedUserId: true },
    });
    expect(carried).toEqual([
      { reason: 'open-ended', mutedUserId: MANAGER },
      { reason: 'still running', mutedUserId: MANAGER },
    ]);
    expect(
      await prisma.socialMessage.findMany({
        where: { seasonId },
        select: { relatedEntityType: true },
      })
    ).toEqual([{ relatedEntityType: 'SEASON_STARTED' }]);
  }, 60_000);
});
