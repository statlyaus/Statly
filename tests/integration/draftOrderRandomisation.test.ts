/**
 * The draft order: random when the league says random, set by the commissioner while the draft is
 * scheduled, and never changed once it has started.
 */
import { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  userId: null as string | null,
  randomInt: vi.fn<(max: number) => number>(),
}));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: {} }));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), apiError: vi.fn() },
}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: vi.fn(async () => mocks.userId) }));
vi.mock('@/server/queue/draftQueue', () => ({
  scheduleDraftStart: vi.fn(),
  cancelDraftStart: vi.fn(),
}));
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    default: { ...actual, randomInt: mocks.randomInt },
    randomInt: mocks.randomInt,
  };
});

import { POST as createDraft } from '@/app/api/drafts/route';
import { GET as readDraft } from '@/app/api/leagues/[id]/draft/route';
import { PUT as putOrder } from '@/app/api/leagues/[id]/draft/order/route';
import { PUT as putSettings } from '@/app/api/leagues/[id]/settings/route';
import { prisma } from '@/lib/prisma';
import { ensureLeagueDraftSetupConverged } from '@/server/draft/services/DraftSetupConvergenceService';
import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { loadKeptPlayers } from '@/server/leagues/keptPlayers';
import { lockLeagueRow } from '@/server/leagues/leagueRowLock';
import { joinLeague, removeLeagueMember } from '@/server/leagues/memberCommands';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const LEAGUE = 'int-order-league';
const SETTINGS = 'int-order-settings';
const users = Array.from({ length: 6 }, (_, index) => `int-order-user-${index + 1}`);
const members = users.map((id) => `${id}-member`);
const [OWNER, MANAGER, CO_COMMISSIONER, , JOINER] = users as [
  string,
  string,
  string,
  string,
  string,
];
// Four teams; the fifth and sixth users are not in the league yet.
const teams = members.slice(0, 4);
const players = Array.from({ length: 30 }, (_, index) => `int-order-player-${index + 1}`);
const params = { params: Promise.resolve({ id: LEAGUE }) };

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: players,
    settingsIds: [SETTINGS],
    userIds: users,
  });

async function seedLeague(pickOrder: 'RANDOM' | 'MANUAL') {
  await prisma.user.createMany({
    data: users.map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.player.createMany({
    data: players.map((id) => ({ id, name: id, club: 'Test', position: 'MID', active: true })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 2,
      benchSize: 0,
      maxTeams: 8,
      pickSeconds: 60,
      positionLimitsJson: { DEF: 0, MID: 2, RUC: 0, FWD: 0, BENCH: 0 },
      draftType: 'SNAKE',
      pickOrder,
      waiverRule: 'ROLLING',
      startAt: new Date(Date.now() + 86_400_000),
      timeZone: 'Australia/Melbourne',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Order',
      inviteCode: 'INTORDER',
      ownerId: OWNER,
      settingsId: SETTINGS,
    },
  });
  await activateLeagueSeason(prisma, LEAGUE);
  await prisma.leagueMember.createMany({
    data: teams.map((id, index) => ({
      id,
      leagueId: LEAGUE,
      userId: users[index]!,
      role: index === 0 ? 'OWNER' : 'MANAGER',
      isCoCommissioner: users[index] === CO_COMMISSIONER,
      teamName: `Team ${index + 1}`,
      draftSlot: index + 1,
      joinedAt: new Date(Date.UTC(2026, 0, index + 1)),
    })),
  });
}

const converge = () => ensureLeagueDraftSetupConverged({ prismaClient: prisma, leagueId: LEAGUE });

/** A league whose scheduled draft holds the teams in join order. */
async function seedScheduledDraft(pickOrder: 'RANDOM' | 'MANUAL') {
  await seedLeague('MANUAL');
  await converge();
  await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { pickOrder } });
  return prisma.draft.findFirstOrThrow({ where: { leagueId: LEAGUE } });
}

const order = async () =>
  (
    await prisma.draftOrder.findMany({
      where: { draft: { leagueId: LEAGUE } },
      orderBy: { slot: 'asc' },
      select: { memberId: true },
    })
  ).map((row) => row.memberId);
const slots = async () =>
  (
    await prisma.leagueMember.findMany({
      where: { leagueId: LEAGUE, isActive: true },
      orderBy: { draftSlot: 'asc' },
      select: { id: true },
    })
  ).map((row) => row.id);
const storedPickOrder = async () =>
  (await prisma.leagueSettings.findUniqueOrThrow({ where: { id: SETTINGS } })).pickOrder;

const request = (path: string, method: string, body: unknown) =>
  new NextRequest(`http://localhost/api/${path}`, {
    method,
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
const saveOrder = (body: unknown) =>
  putOrder(request(`leagues/${LEAGUE}/draft/order`, 'PUT', body), params);
const saveSettings = (body: unknown) =>
  putSettings(request(`leagues/${LEAGUE}/settings`, 'PUT', body), params);

beforeEach(async () => {
  await removeFixture();
  mocks.userId = OWNER;
  // Always the first of the choices, so a shuffle of [1, 2, 3, 4] is [2, 3, 4, 1].
  mocks.randomInt.mockReset().mockReturnValue(0);
});
afterAll(removeFixture);

const SHUFFLED = [teams[1], teams[2], teams[3], teams[0]];

describe('creating the draft through setup convergence', () => {
  it('shuffles the teams when the pick order is random', async () => {
    await seedLeague('RANDOM');

    await converge();

    expect(await order()).toEqual(SHUFFLED);
    expect(await slots()).toEqual(SHUFFLED);
  });

  it('keeps the slot order when the pick order is manual', async () => {
    await seedLeague('MANUAL');

    await converge();

    expect(await order()).toEqual(teams);
    expect(mocks.randomInt).not.toHaveBeenCalled();
  });

  it('does not touch the order on a later run', async () => {
    await seedLeague('RANDOM');
    await converge();
    mocks.randomInt.mockReturnValue(1);

    await converge();

    expect(await order()).toEqual(SHUFFLED);
  });

  it('places only the missing team when the order is stale', async () => {
    const draft = await seedScheduledDraft('RANDOM');
    await prisma.draftOrder.deleteMany({ where: { draftId: draft.id, memberId: teams[2] } });
    mocks.randomInt.mockReturnValue(1);

    await converge();

    expect(await order()).toEqual([teams[0], teams[2], teams[1], teams[3]]);
  });

  it('leaves a draft alone that starts while convergence waits for the league', async () => {
    const draft = await seedScheduledDraft('RANDOM');
    // A stale order, so convergence would rewrite it if it believed the draft was still scheduled.
    await prisma.draftOrder.deleteMany({ where: { draftId: draft.id, memberId: teams[2] } });
    const started = [teams[0], teams[1], teams[3]];

    await whileDraftStarts(draft.id, converge);

    expect(await order()).toEqual(started);
  });
});

describe('what the league is told before and at the start', () => {
  const posts = async () =>
    (
      await prisma.socialMessage.findMany({
        where: { leagueId: LEAGUE },
        orderBy: { createdAt: 'asc' },
        select: { content: true },
      })
    ).map((message) => message.content);

  it('says pick swaps went when the order changed', async () => {
    const draft = await seedScheduledDraft('MANUAL');
    await prisma.draftPickOwnership.create({
      data: { draftId: draft.id, round: 1, originalSlot: 1, ownerMemberId: teams[1]! },
    });
    await prisma.draftOrder.deleteMany({ where: { draftId: draft.id, memberId: teams[2] } });

    await converge();

    expect(await prisma.draftPickOwnership.count({ where: { draftId: draft.id } })).toBe(0);
    expect(await posts()).toEqual([expect.stringContaining('swap')]);
  });

  it('names a kept player who could not be placed, and shows keepers as taken until then', async () => {
    const draft = await seedScheduledDraft('MANUAL');
    await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { keeperCount: 1 } });
    await prisma.leagueKeeper.createMany({
      data: [0, 1].map((index) => ({
        leagueId: LEAGUE,
        seasonId: draft.seasonId!,
        memberId: teams[index]!,
        playerId: players[index]!,
      })),
    });
    await prisma.player.update({ where: { id: players[1] }, data: { active: false } });
    const kept = async () =>
      (await loadKeptPlayers(prisma, { leagueIds: [LEAGUE], playerIds: players })).length;
    expect(await kept()).toBe(2);

    await new DraftApplicationService().startDraft({ draftId: draft.id, actorUserId: OWNER });

    expect(await kept()).toBe(0);
    expect((await posts()).filter((post) => post?.includes(players[1]!))).toEqual([
      expect.stringContaining('(Team 2)'),
    ]);
  });
});

describe('joining a league with a scheduled draft', () => {
  it('puts the new team in a random place when the pick order is random', async () => {
    await seedScheduledDraft('RANDOM');
    mocks.randomInt.mockReturnValue(1);

    const result = await joinLeague({ leagueId: LEAGUE, userId: JOINER });

    expect(result).toMatchObject({ ok: true, data: { draftSlot: 2, memberCount: 5 } });
    const joined = result.ok ? result.data.member.id : '';
    expect(await order()).toEqual([teams[0], joined, teams[1], teams[2], teams[3]]);
    expect(await slots()).toEqual(await order());
    expect(mocks.randomInt).toHaveBeenCalledWith(5);
  });

  it('puts the new team last when the pick order is manual', async () => {
    await seedScheduledDraft('MANUAL');

    const result = await joinLeague({ leagueId: LEAGUE, userId: JOINER });

    expect(result).toMatchObject({ ok: true, data: { draftSlot: 5 } });
    expect((await order()).slice(0, 4)).toEqual(teams);
  });

  it('keeps the Bloodsucker out of the order and after every team', async () => {
    await seedScheduledDraft('RANDOM');
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: { leagueFormat: 'BLOODSUCKER', bloodsuckerMemberId: teams[1] },
    });
    await converge();
    mocks.randomInt.mockReset().mockReturnValue(3);

    const result = await joinLeague({ leagueId: LEAGUE, userId: JOINER });

    const joined = result.ok ? result.data.member.id : '';
    expect(await order()).toEqual([teams[0], teams[2], teams[3], joined]);
    expect(await slots()).toEqual([teams[0], teams[2], teams[3], joined, teams[1]]);
    expect(mocks.randomInt).toHaveBeenCalledWith(4);
  });
});

/** Starts the draft in a transaction that `work` has to wait for, then lets both finish. */
async function whileDraftStarts<T>(draftId: string, work: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const mayCommit = new Promise<void>((resolve) => (release = resolve));
  let held!: () => void;
  const lockHeld = new Promise<void>((resolve) => (held = resolve));
  const start = prisma.$transaction(
    async (tx) => {
      await lockLeagueRow(tx, LEAGUE);
      await tx.draft.update({
        where: { id: draftId },
        data: { status: 'LIVE', lobbyStatus: 'LIVE', startedAt: new Date() },
      });
      held();
      await mayCommit;
    },
    { timeout: 20_000 }
  );
  await lockHeld;
  const pending = work();
  // Give the work time to reach the lock (or, without one, to do its damage).
  await new Promise((resolve) => setTimeout(resolve, 400));
  release();
  await start;
  return pending;
}

describe('PUT /api/leagues/[id]/draft/order', () => {
  it('saves the order the commissioner chose, as manual, with an audit row', async () => {
    const draft = await seedScheduledDraft('RANDOM');
    const chosen = [teams[3], teams[0], teams[2], teams[1]];

    const response = await saveOrder({ draftId: draft.id, memberIds: chosen });

    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(data.pickOrder).toBe('manual');
    expect(data.order.map((team: { id: string }) => team.id)).toEqual(chosen);
    expect(data.order[0]).toEqual({ id: teams[3], teamName: 'Team 4' });
    expect(await order()).toEqual(chosen);
    expect(await slots()).toEqual(chosen);
    expect(await storedPickOrder()).toBe('MANUAL');
    const audit = await prisma.leagueCompetitionAudit.findFirstOrThrow({
      where: { leagueId: LEAGUE },
    });
    expect(audit).toMatchObject({
      actorMemberId: teams[0],
      payloadJson: {
        reason: 'DRAFT_ORDER_CHANGED',
        seasonId: draft.seasonId,
        draftId: draft.id,
        before: { pickOrder: 'RANDOM', memberIds: teams },
        after: { pickOrder: 'MANUAL', memberIds: chosen },
      },
    });
  });

  it('randomises on the server for a co-commissioner and stores random', async () => {
    const draft = await seedScheduledDraft('MANUAL');
    mocks.userId = CO_COMMISSIONER;

    const response = await saveOrder({ draftId: draft.id, randomise: true });

    expect(response.status).toBe(200);
    expect(await order()).toEqual(SHUFFLED);
    expect(await storedPickOrder()).toBe('RANDOM');
  });

  it('refuses a manager who does not run the league, and anyone signed out', async () => {
    const draft = await seedScheduledDraft('MANUAL');

    mocks.userId = MANAGER;
    expect((await saveOrder({ draftId: draft.id, randomise: true })).status).toBe(403);
    mocks.userId = null;
    expect((await saveOrder({ draftId: draft.id, randomise: true })).status).toBe(401);
    expect(await order()).toEqual(teams);
  });

  it.each([
    ['a team is missing', () => teams.slice(0, 3)],
    ['a team is listed twice', () => [teams[0], teams[0], teams[1], teams[2]]],
    ['a team is not in the league', () => [...teams.slice(0, 3), members[4]]],
  ])('refuses the order when %s', async (_label, memberIds) => {
    const draft = await seedScheduledDraft('MANUAL');

    const response = await saveOrder({ draftId: draft.id, memberIds: memberIds() });

    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/joined or left/u);
    expect(await order()).toEqual(teams);
  });

  it('refuses a draft from another season of the league', async () => {
    await seedScheduledDraft('MANUAL');

    const response = await saveOrder({ draftId: 'last-seasons-draft', randomise: true });

    expect(response.status).toBe(409);
    expect(await order()).toEqual(teams);
  });

  it.each([{}, { memberIds: 'a' }, { memberIds: [1] }, { draftId: 'd' }, null])(
    'refuses a body without an order: %j',
    async (body) => {
      expect((await saveOrder(body)).status).toBe(400);
    }
  );

  it('never changes the order of a draft that starts while the change is in flight', async () => {
    const draft = await seedScheduledDraft('MANUAL');

    const response = await whileDraftStarts(draft.id, () =>
      saveOrder({ draftId: draft.id, randomise: true })
    );

    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/has started/u);
    expect(await order()).toEqual(teams);
    expect(await storedPickOrder()).toBe('MANUAL');
  });
});

describe('the league settings save', () => {
  it('redraws a scheduled order when the pick order goes from manual to random', async () => {
    await seedScheduledDraft('MANUAL');

    const response = await saveSettings({ draft: { pickOrder: 'random' } });

    expect(response.status).toBe(200);
    expect(await order()).toEqual(SHUFFLED);
    expect(await slots()).toEqual(SHUFFLED);
  });

  it.each([
    ['RANDOM', { draft: { pickOrder: 'random' }, trade: { tradeLimit: 4 } }],
    ['RANDOM', { draft: { pickOrder: 'manual' } }],
    ['MANUAL', { draft: { pickOrder: 'manual', timePerPick: 90 } }],
    ['MANUAL', { trade: { tradeLimit: 4 } }],
  ] as const)('leaves a %s order alone on save %j', async (pickOrder, body) => {
    await seedScheduledDraft(pickOrder);

    expect((await saveSettings(body)).status).toBe(200);

    expect(await order()).toEqual(teams);
    expect(mocks.randomInt).not.toHaveBeenCalled();
  });
});

describe('GET /api/leagues/[id]/draft', () => {
  it('returns the order of a scheduled draft', async () => {
    await seedScheduledDraft('RANDOM');

    const response = await readDraft(
      new NextRequest(`http://localhost/api/leagues/${LEAGUE}/draft`),
      params
    );

    const { data } = await response.json();
    expect(data.draft.pickOrder).toBe('random');
    expect(data.draft.order).toEqual(
      teams.map((id, index) => ({ id, teamName: `Team ${index + 1}` }))
    );
  });
});

describe('POST /api/drafts after the membership changed', () => {
  const participants = (ids: readonly string[]) =>
    ids.map((memberId, index) => ({
      memberId,
      userId: memberId.replace(/-member$/u, ''),
      displayName: memberId,
      draftOrder: index + 1,
    }));
  const create = (ids: readonly string[]) =>
    createDraft(
      request('drafts', 'POST', {
        name: 'Order draft',
        leagueId: LEAGUE,
        leagueSize: 4,
        draftType: 'snake',
        timePerPick: 60,
        pickOrder: 'manual',
        participants: participants(ids),
      })
    );

  it('answers 409 when a manager joined while the setup page was open', async () => {
    await seedLeague('MANUAL');
    // With a start time saved, the join would make the draft itself.
    await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { startAt: null } });
    await joinLeague({ leagueId: LEAGUE, userId: JOINER });

    const response = await create(teams);

    expect(response.status).toBe(409);
    expect((await response.json()).error.message).toMatch(/Refresh the page/u);
    expect(await prisma.draft.count({ where: { leagueId: LEAGUE } })).toBe(0);
  });

  it('answers 409 when one manager left and another joined', async () => {
    await seedLeague('MANUAL');
    await removeLeagueMember({ leagueId: LEAGUE, actorUserId: OWNER, targetUserId: MANAGER });
    await joinLeague({ leagueId: LEAGUE, userId: JOINER });

    expect((await create(teams)).status).toBe(409);
  });

  it('creates the draft in the order sent when the teams still match', async () => {
    await seedLeague('MANUAL');
    const chosen = [teams[2], teams[0], teams[3], teams[1]] as string[];

    expect((await create(chosen)).status).toBe(201);
    expect(await order()).toEqual(chosen);
  });
});
