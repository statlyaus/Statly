/**
 * The daily 6 am Melbourne waiver run against PostgreSQL: due claims are processed in that hour only,
 * claims whose waiver period has not ended are left pending, and every claim on a contested player
 * competes at the run where the first of them is due.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: {} }));

import { prisma } from '@/lib/prisma';
import {
  PrismaWaiverClaimStore,
  WaiverProcessingService,
} from '@/server/waivers/WaiverProcessingService';
import { processDueLeagueWaivers } from '@/server/waivers/waiverSchedule';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const LEAGUE = 'int-waiver-schedule-league';
const SETTINGS = 'int-waiver-schedule-settings';
const USER = 'int-waiver-schedule-user';
const MEMBER = `${USER}-member`;
const RIVAL_USER = 'int-waiver-schedule-rival';
const RIVAL = `${RIVAL_USER}-member`;
const PLAYERS = ['int-waiver-schedule-due', 'int-waiver-schedule-later'];
// 6:30 am and 7:30 am in Melbourne on 15 January (daylight saving, UTC+11).
const SIX_AM = new Date('2026-01-14T19:30:00Z');
const SEVEN_AM = new Date('2026-01-14T20:30:00Z');
// Due just before that day's 6 am run, and just after it.
const BEFORE_RUN = new Date('2026-01-14T18:59:00Z');
const AFTER_RUN = new Date('2026-01-14T19:15:00Z');
const DAY_BEFORE = new Date('2026-01-13T19:00:00Z');

// The run only takes claims made by its 6 am cut-off, so claims under test are dated the day before.
const backdateClaims = () =>
  prisma.teamAction.updateMany({
    where: { leagueId: LEAGUE, actionType: 'WAIVER_CLAIM' },
    data: { createdAt: DAY_BEFORE },
  });

// Firestore is a write-only compatibility projection here; nothing under test reads it back.
const store = new PrismaWaiverClaimStore(prisma);
const service = new WaiverProcessingService(prisma, store);

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS,
    settingsIds: [SETTINGS],
    userIds: [USER, RIVAL_USER],
  });

beforeEach(async () => {
  await removeFixture();
  await prisma.user.createMany({
    data: [USER, RIVAL_USER].map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.player.createMany({
    data: PLAYERS.map((id) => ({ id, name: id, club: 'Test', position: 'MID' })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 4,
      benchSize: 0,
      maxTeams: 2,
      pickSeconds: 60,
      draftType: 'SNAKE',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Schedule',
      inviteCode: 'INTWSCHD',
      ownerId: USER,
      settingsId: SETTINGS,
    },
  });
  // Claims open once the season's draft is complete.
  await prisma.draft.create({
    data: {
      leagueId: LEAGUE,
      seasonId: await activateLeagueSeason(prisma, LEAGUE),
      status: 'COMPLETED',
      totalPicks: 0,
    },
  });
  await prisma.leagueMember.create({
    data: { id: MEMBER, leagueId: LEAGUE, userId: USER, role: 'OWNER', teamName: 'Early Risers' },
  });
  // Joins second, so has the worse waiver priority.
  await prisma.leagueMember.create({
    data: {
      id: RIVAL,
      leagueId: LEAGUE,
      userId: RIVAL_USER,
      role: 'MANAGER',
      teamName: 'Night Owls',
      joinedAt: new Date(Date.now() + 1_000),
    },
  });
  for (const playerId of PLAYERS) {
    await store.submitClaim({
      leagueId: LEAGUE,
      userId: USER,
      teamId: MEMBER,
      playerId,
      waiverSettings: { system: 'PRIORITY' },
    });
  }
  // One claim's waiver period has ended by 6 am; the other's has not ended at all yet.
  await prisma.teamAction.updateMany({
    where: { leagueId: LEAGUE, details: { path: ['playerId'], equals: PLAYERS[0] } },
    data: { processingAt: BEFORE_RUN },
  });
  await prisma.teamAction.updateMany({
    where: { leagueId: LEAGUE, details: { path: ['playerId'], equals: PLAYERS[1] } },
    data: { processingAt: new Date(Date.now() + 24 * 60 * 60_000) },
  });
  await backdateClaims();
});

afterAll(removeFixture);

const statusOf = async (playerId: string) =>
  (
    await prisma.teamAction.findFirstOrThrow({
      where: { leagueId: LEAGUE, details: { path: ['playerId'], equals: playerId } },
      select: { status: true },
    })
  ).status;

describe('daily waiver run', () => {
  it('leaves a claim that fell due after the 6 am run for the next day', async () => {
    await prisma.teamAction.updateMany({
      where: { leagueId: LEAGUE, details: { path: ['playerId'], equals: PLAYERS[0] } },
      data: { processingAt: AFTER_RUN },
    });

    const run = await processDueLeagueWaivers(SEVEN_AM, service);

    expect(run.leagues.map((league) => league.leagueId)).not.toContain(LEAGUE);
    expect(await statusOf(PLAYERS[0])).toBe('PENDING');
  });

  it('settles at a later tick that day a due claim the 6 am run did not', async () => {
    const run = await processDueLeagueWaivers(SEVEN_AM, service);

    expect(run.failedLeagueIds).not.toContain(LEAGUE);
    expect(await statusOf(PLAYERS[0])).toBe('PROCESSED');
    expect(await statusOf(PLAYERS[1])).toBe('PENDING');
  });

  it('processes due claims at 6 am and leaves claims that are not yet due', async () => {
    const run = await processDueLeagueWaivers(SIX_AM, service);

    expect(run.ran).toBe(true);
    expect(run.failedLeagueIds).toEqual([]);
    expect(run.leagues.find((league) => league.leagueId === LEAGUE)).toMatchObject({
      processed: 1,
    });
    expect(await statusOf(PLAYERS[0])).toBe('PROCESSED');
    expect(await statusOf(PLAYERS[1])).toBe('PENDING');
    expect(
      await prisma.leagueRosterPlayer.count({ where: { leagueId: LEAGUE, playerId: PLAYERS[0] } })
    ).toBe(1);
  });

  it('awards a contested player by priority, not to the claim that fell due first', async () => {
    // The rival's claim on the later player is due now; the better-priority member's claim on him
    // was submitted later and is not due until tomorrow. Both compete at this run. The member's
    // other claim is removed so a win there cannot drop them to last priority first.
    await prisma.teamAction.deleteMany({
      where: { leagueId: LEAGUE, details: { path: ['playerId'], equals: PLAYERS[0] } },
    });
    const rivalClaim = await store.submitClaim({
      leagueId: LEAGUE,
      userId: RIVAL_USER,
      teamId: RIVAL,
      playerId: PLAYERS[1],
      waiverSettings: { system: 'PRIORITY' },
    });
    await prisma.teamAction.update({
      where: { id: rivalClaim.id },
      data: { processingAt: BEFORE_RUN },
    });
    await backdateClaims();

    const run = await processDueLeagueWaivers(SIX_AM, service);

    expect(run.failedLeagueIds).toEqual([]);
    expect(
      await prisma.leagueRosterPlayer.findMany({
        where: { leagueId: LEAGUE, playerId: PLAYERS[1] },
        select: { memberId: true },
      })
    ).toEqual([{ memberId: MEMBER }]);
    expect(
      (await prisma.teamAction.findUniqueOrThrow({ where: { id: rivalClaim.id } })).status
    ).toBe('REJECTED');
  });

  it('awards a contested FAAB player to the higher bid, even when that claim is not due yet', async () => {
    // The member, with the better priority, bids low and is due now; the rival bids high on the
    // same player and is not due until tomorrow. Only the bid can make the rival win.
    await prisma.teamAction.deleteMany({ where: { leagueId: LEAGUE, actionType: 'WAIVER_CLAIM' } });
    await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { faabBudget: 100 } });
    const faab = { system: 'FAAB' as const, faabBudget: 100 };
    const memberClaim = await store.submitClaim({
      leagueId: LEAGUE,
      userId: USER,
      teamId: MEMBER,
      playerId: PLAYERS[1],
      bidAmount: 2,
      waiverSettings: faab,
    });
    await prisma.teamAction.update({
      where: { id: memberClaim.id },
      data: { processingAt: BEFORE_RUN },
    });
    await store.submitClaim({
      leagueId: LEAGUE,
      userId: RIVAL_USER,
      teamId: RIVAL,
      playerId: PLAYERS[1],
      bidAmount: 10,
      waiverSettings: faab,
    });
    await backdateClaims();

    const run = await processDueLeagueWaivers(SIX_AM, service);

    expect(run.failedLeagueIds).toEqual([]);
    expect(
      await prisma.leagueRosterPlayer.findMany({
        where: { leagueId: LEAGUE, playerId: PLAYERS[1] },
        select: { memberId: true },
      })
    ).toEqual([{ memberId: RIVAL }]);
    expect(
      (await prisma.teamAction.findUniqueOrThrow({ where: { id: memberClaim.id } })).status
    ).toBe('REJECTED');
  });

  it('keeps a claim made after the 6 am run out of a later tick, even on a contested player', async () => {
    // The member's claim on the later player is due by 6 am; the rival claims him after 6 am.
    await prisma.teamAction.updateMany({
      where: { leagueId: LEAGUE, details: { path: ['playerId'], equals: PLAYERS[1] } },
      data: { processingAt: BEFORE_RUN },
    });
    const late = await store.submitClaim({
      leagueId: LEAGUE,
      userId: RIVAL_USER,
      teamId: RIVAL,
      playerId: PLAYERS[1],
      waiverSettings: { system: 'PRIORITY' },
    });
    await prisma.teamAction.update({ where: { id: late.id }, data: { createdAt: AFTER_RUN } });

    await processDueLeagueWaivers(SEVEN_AM, service);

    expect((await prisma.teamAction.findUniqueOrThrow({ where: { id: late.id } })).status).toBe(
      'PENDING'
    );
  });
});

describe("changing a coach's own pending claims", () => {
  const ownClaims = async () =>
    (
      await prisma.teamAction.findMany({
        where: { leagueId: LEAGUE, memberId: MEMBER, actionType: 'WAIVER_CLAIM' },
        select: { id: true, details: true, processingAt: true },
      })
    )
      .map((claim) => ({ ...claim, details: claim.details as Record<string, unknown> }))
      .sort((a, b) => Number(a.details.priority ?? 9) - Number(b.details.priority ?? 9));
  const update = (change: Parameters<typeof store.updatePendingClaims>[0]['change']) =>
    store.updatePendingClaims({ leagueId: LEAGUE, memberId: MEMBER, change });

  it('puts a new claim last and saves the order the coach gives them', async () => {
    const before = await ownClaims();
    expect(before.map((claim) => claim.details.priority)).toEqual([1, 2]);
    // A row with no player is not listed, so the order the page sends leaves it out.
    const { leagueId, seasonId } = await prisma.teamAction.findUniqueOrThrow({
      where: { id: before[0]!.id },
    });
    await prisma.teamAction.create({
      data: { leagueId, seasonId, memberId: MEMBER, actionType: 'WAIVER_CLAIM', details: {} },
    });

    await update({ order: [before[1]!.id, before[0]!.id] });

    const after = await ownClaims();
    expect(after.slice(0, 2).map((claim) => claim.id)).toEqual([before[1]!.id, before[0]!.id]);
    expect(after[0]!.processingAt).toEqual(before[1]!.processingAt);
  });

  it('refuses an order that leaves out, repeats or adds a claim', async () => {
    const [first, second] = await ownClaims();
    for (const order of [[first!.id], [first!.id, first!.id], [first!.id, 'someone-else']]) {
      await expect(update({ order })).rejects.toMatchObject({ code: 'CLAIMS_CHANGED' });
    }
    expect((await ownClaims()).map((claim) => claim.id)).toEqual([first!.id, second!.id]);
  });

  it('changes who a claim drops, clears it, and refuses a player who is not on the roster', async () => {
    const [claim] = await ownClaims();
    await prisma.leagueRosterPlayer.create({
      data: {
        leagueId: LEAGUE,
        memberId: MEMBER,
        playerId: PLAYERS[1]!,
      },
    });
    await update({ claimId: claim!.id, dropPlayerId: PLAYERS[1]! });
    expect((await ownClaims())[0]!.details).toEqual({
      ...claim!.details,
      dropPlayerId: PLAYERS[1],
    });

    await expect(update({ claimId: claim!.id, dropPlayerId: PLAYERS[0]! })).rejects.toMatchObject({
      code: 'DROP_NOT_ON_ROSTER',
    });
    await update({ claimId: claim!.id, dropPlayerId: null });
    expect((await ownClaims())[0]!.details).toEqual(claim!.details);
  });

  it('leaves a cancelled claim and a rival claim alone', async () => {
    const [claim] = await ownClaims();
    await expect(
      store.updatePendingClaims({
        leagueId: LEAGUE,
        memberId: RIVAL,
        change: { claimId: claim!.id, dropPlayerId: null },
      })
    ).rejects.toMatchObject({ code: 'CLAIM_NOT_PENDING' });
    await prisma.teamAction.update({ where: { id: claim!.id }, data: { status: 'CANCELLED' } });
    await expect(update({ claimId: claim!.id, dropPlayerId: null })).rejects.toMatchObject({
      code: 'CLAIM_NOT_PENDING',
    });
  });

  it('waits for a run that is settling the league, but not for one that died', async () => {
    const order = (await ownClaims()).map((claim) => claim.id).reverse();
    await store.acquireProcessingLease(LEAGUE);
    await expect(update({ order })).rejects.toMatchObject({ code: 'WAIVERS_RUNNING' });

    await prisma.league.update({
      where: { id: LEAGUE },
      data: { waiverRunStartedAt: new Date(Date.now() - 16 * 60_000) },
    });
    await update({ order });
    expect((await ownClaims()).map((claim) => claim.id)).toEqual(order);
  });
});
