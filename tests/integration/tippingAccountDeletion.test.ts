/**
 * A tipping or display name save at the same moment as the account's deletion, against real PostgreSQL connections.
 * The account is in a fantasy league, so its row stays, anonymised: nothing may be left on it, and
 * neither side may fail with a deadlock.
 */
import {
  DraftType,
  LeagueRole,
  PickOrder,
  WaiverRule,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { deleteUser: vi.fn() },
  firebaseAdminIsDisabled: () => true,
}));

import { prisma } from '@/lib/prisma';
import { deletedAccountEmail } from '@/lib/externalUserEmail';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import { saveAccountDisplayName } from '@/server/account/saveDisplayName';
import { createTippingComp, joinTippingComp } from '@/server/tipping/compCommands';
import { setJokerRound } from '@/server/tipping/jokerCommands';
import { saveTips } from '@/server/tipping/tipCommands';

const SEASON = 1907;
const P = 'tipping-del-int';
const ANN = `${P}-ann`;
const BOB = `${P}-bob`;
const USERS = [ANN, BOB];
const LEAGUE = `${P}-league`;
const MATCHES = [
  [`${SEASON}-R1-CAR-RIC`, 'Carlton', 'Richmond'],
  [`${SEASON}-R1-SYD-COL`, 'Sydney', 'Collingwood'],
] as const;

const tip = (index: number) => ({
  matchUid: MATCHES[index][0],
  pickedClub: MATCHES[index][1],
  margin: null,
});
const saveAnnTips = (indexes: readonly number[]) =>
  saveTips({ userId: ANN, season: SEASON, round: 1, tips: indexes.map(tip) });

const waitingOnLocks = async (count: number) =>
  vi.waitFor(
    async () => {
      const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'`;
      expect(waiting).toBeGreaterThanOrEqual(count);
    },
    { timeout: 4_000, interval: 20 }
  );

/**
 * Starts `save` once Ann's deletion holds her User row and has not removed her tips yet: the deletion
 * is held up on her comp membership, which it removes in between.
 */
async function saveDuringDeletion<T>(save: () => Promise<T>, prismaOutcome = 'anonymised') {
  let deleting!: ReturnType<typeof deleteAccountForUser>;
  let saving!: Promise<T>;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "TippingCompMember" WHERE "userId" = ${ANN} FOR UPDATE`;
    deleting = deleteAccountForUser(ANN);
    deleting.catch(() => undefined);
    await waitingOnLocks(1);
    saving = save();
    saving.catch(() => undefined);
    await waitingOnLocks(2);
  });
  const [deleted, saved] = await Promise.allSettled([deleting, saving]);
  expect(deleted).toMatchObject({ status: 'fulfilled', value: { prismaOutcome } });
  return saved;
}

const refused = { status: 'fulfilled', value: { ok: false, code: 'account-deleted' } };

async function leftOnAnn() {
  const where = { userId: ANN };
  return {
    tips: await prisma.tip.count({ where }),
    jokers: await prisma.tippingJokerRound.count({ where }),
    memberships: await prisma.tippingCompMember.count({ where }),
    comps: await prisma.tippingComp.count({ where: { ownerId: ANN } }),
  };
}
const NOTHING = { tips: 0, jokers: 0, memberships: 0, comps: 0 };

async function cleanup() {
  await prisma.tippingComp.deleteMany({ where: { ownerId: { in: USERS } } });
  await prisma.tip.deleteMany({ where: { season: SEASON } });
  await prisma.leagueMember.deleteMany({ where: { leagueId: LEAGUE } });
  await prisma.league.deleteMany({ where: { id: LEAGUE } });
  await prisma.leagueSettings.deleteMany({ where: { id: LEAGUE } });
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.user.deleteMany({ where: { id: { in: USERS } } });
}

const makeComp = (userId: string, client?: PrismaClient) =>
  createTippingComp(
    { userId, name: 'Deletion comp', displayName: 'Robbo', season: SEASON },
    client
  );
async function bobsCode(): Promise<string> {
  const comp = await makeComp(BOB);
  if (!comp.ok) throw new Error(comp.message);
  return comp.data.inviteCode;
}
const annJoins = (code: string) => joinTippingComp({ userId: ANN, code, displayName: 'Ann' });

describe('a save during an account deletion', () => {
  beforeEach(async () => {
    await cleanup();
    await prisma.aflMatch.createMany({
      data: MATCHES.map(([matchUid, homeTeam, awayTeam]) => ({
        matchUid,
        season: SEASON,
        roundNumber: 1,
        homeTeam,
        awayTeam,
        venue: 'M.C.G.',
        startTimeUtc: new Date(Date.now() + 24 * 3_600_000),
        status: 'scheduled' as const,
        confirmedByeTeamsJson: [],
      })),
    });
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
        id: LEAGUE,
        rosterSize: 2,
        benchSize: 0,
        maxTeams: 2,
        pickSeconds: 60,
        positionLimitsJson: {},
        draftType: DraftType.SNAKE,
        pickOrder: PickOrder.MANUAL,
        waiverRule: WaiverRule.ROLLING,
        startAt: new Date(),
        timeZone: 'Australia/Melbourne',
      },
    });
    await prisma.league.create({
      data: {
        id: LEAGUE,
        name: 'Deletion league',
        inviteCode: 'INTTDEL1',
        ownerId: ANN,
        settingsId: LEAGUE,
        categoriesJson: [],
        members: { create: { userId: ANN, teamName: 'Ann FC', role: LeagueRole.OWNER } },
      },
    });
    await annJoins(await bobsCode());
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('does not deadlock when a stored tip is saved again with another', async () => {
    await expect(saveAnnTips([0])).resolves.toMatchObject({ ok: true });
    expect(await saveDuringDeletion(() => saveAnnTips([0, 1]))).toMatchObject(refused);
    expect(await leftOnAnn()).toEqual(NOTHING);
  });

  it('leaves no tips when none was stored', async () => {
    expect(await saveDuringDeletion(() => saveAnnTips([0, 1]))).toMatchObject(refused);
    expect(await leftOnAnn()).toEqual(NOTHING);
  });

  it('leaves no Joker', async () => {
    const save = () => setJokerRound({ userId: ANN, season: SEASON, round: 1 });
    expect(await saveDuringDeletion(save)).toMatchObject(refused);
    expect(await leftOnAnn()).toEqual(NOTHING);
  });

  it('leaves no membership of a comp joined meanwhile', async () => {
    const code = await bobsCode();
    expect(await saveDuringDeletion(() => annJoins(code))).toMatchObject(refused);
    expect(await leftOnAnn()).toEqual(NOTHING);
  });

  it('leaves no comp made meanwhile', async () => {
    expect(await saveDuringDeletion(() => makeComp(ANN))).toMatchObject(refused);
    expect(await leftOnAnn()).toEqual(NOTHING);
  });

  const anonymised = { displayName: 'Deleted user', email: deletedAccountEmail(ANN) };

  it('puts no name back on an account anonymised meanwhile', async () => {
    const saved = await saveDuringDeletion(() => saveAccountDisplayName(ANN, 'Ann Real'));
    expect(await prisma.user.findUnique({ where: { id: ANN } })).toMatchObject(anonymised);
    expect(saved).toEqual({ status: 'fulfilled', value: null });
  });

  it('puts no name back on an account anonymised before', async () => {
    await deleteAccountForUser(ANN);
    await expect(saveAccountDisplayName(ANN, 'Ann Real')).resolves.toBeNull();
    expect(await prisma.user.findUnique({ where: { id: ANN } })).toMatchObject(anonymised);
  });

  it('does not make an account again that is removed meanwhile', async () => {
    await prisma.leagueMember.deleteMany({ where: { leagueId: LEAGUE } });
    await prisma.league.deleteMany({ where: { id: LEAGUE } });
    const saved = await saveDuringDeletion(
      () => saveAccountDisplayName(ANN, 'Ann Real'),
      'deleted'
    );
    expect(await prisma.user.findUnique({ where: { id: ANN } })).toBeNull();
    expect(saved).toEqual({ status: 'fulfilled', value: null });
  });

  it('deletes a comp whose making was under way when the deletion started', async () => {
    let deleting!: ReturnType<typeof deleteAccountForUser>;
    // Pauses the make after its locks, while the comp is not visible to the deletion yet.
    const client = {
      $transaction: (work: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        prisma.$transaction(async (tx) => {
          const made = await work(tx);
          deleting = deleteAccountForUser(ANN);
          deleting.catch(() => undefined);
          await waitingOnLocks(1);
          return made;
        }),
    } as unknown as PrismaClient;
    await expect(makeComp(ANN, client)).resolves.toMatchObject({ ok: true });
    await expect(deleting).resolves.toMatchObject({ prismaOutcome: 'anonymised' });
    expect(await leftOnAnn()).toEqual(NOTHING);
  });
});
