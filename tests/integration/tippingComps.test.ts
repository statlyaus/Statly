/**
 * Tipping comps against the migrated PostgreSQL schema: create, join by code (a pasted link too),
 * owner-only changes, rules that lock once the season starts, removal that rotates the code, and a
 * ladder that scores from the current official result, applies the comp's missed-tip rule, and never
 * shows another member's tip before that match locks.
 */
import type { Prisma } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import {
  createTippingComp,
  joinTippingComp,
  leaveTippingComp,
  MAX_COMPS_OWNED,
  removeTippingMember,
  renameTippingMember,
  renewTippingComp,
  updateTippingComp,
} from '@/server/tipping/compCommands';
import { compSeason, currentTippingSeason } from '@/server/tipping/fixture';
import {
  loadMyTippingComps,
  loadTippingCompView,
  loadTippingRound,
} from '@/server/tipping/readModels';
import { saveTips } from '@/server/tipping/tipCommands';

vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { deleteUser: vi.fn() },
  firebaseAdminIsDisabled: () => true,
}));

const SEASON = 1903;
const OWNER = 'tipping-int-owner';
const MEMBER = 'tipping-int-member';
const OUTSIDER = 'tipping-int-outsider';
const THIRD = 'tipping-int-third';
const USERS = [OWNER, MEMBER, OUTSIDER, THIRD];

const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000);
/** A season after every other in the test database, for what follows a season's last match. */
const LAST_SEASON = 2098;
const PLAYED = `${SEASON}-R1-GEE-HAW`;
const OPEN = `${SEASON}-R1-CAR-RIC`;

async function cleanup() {
  await prisma.tippingComp.deleteMany({ where: { ownerId: { in: USERS } } });
  await prisma.tip.deleteMany({ where: { season: SEASON } });
  await prisma.$executeRaw`DELETE FROM "AflMatchResult" WHERE "season" = ${SEASON}`;
  await prisma.$executeRaw`DELETE FROM "AflMatchResult" WHERE "season" = ${LAST_SEASON}`;
  await prisma.aflMatch.deleteMany({ where: { season: { in: [SEASON, LAST_SEASON] } } });
  await prisma.user.deleteMany({ where: { id: { in: USERS } } });
}

async function seed() {
  // Both matches start in the future while tips go in; the played one is moved into the past after.
  await prisma.aflMatch.createMany({
    data: [
      {
        matchUid: PLAYED,
        season: SEASON,
        roundNumber: 1,
        homeTeam: 'Geelong',
        awayTeam: 'Hawthorn',
        venue: 'Kardinia Park',
        startTimeUtc: hoursFromNow(1),
        status: 'scheduled',
        confirmedByeTeamsJson: [],
      },
      {
        matchUid: OPEN,
        season: SEASON,
        roundNumber: 1,
        homeTeam: 'Carlton',
        awayTeam: 'Richmond',
        venue: 'M.C.G.',
        startTimeUtc: hoursFromNow(48),
        status: 'scheduled',
        confirmedByeTeamsJson: [],
      },
    ],
  });
}

async function playFirstMatch(homePoints: number, awayPoints: number) {
  await prisma.aflMatch.update({
    where: { matchUid: PLAYED },
    data: { startTimeUtc: hoursFromNow(-3), status: 'final' },
  });
  await prisma.aflMatchResult.create({
    data: {
      season: SEASON,
      round: 1,
      matchId: '1903001',
      matchUid: PLAYED,
      homeClub: 'Geelong',
      awayClub: 'Hawthorn',
      homePoints,
      awayPoints,
      margin: homePoints - awayPoints,
      status: 'FINAL',
      fetchedAt: new Date(),
      contentHash: `hash-${homePoints}-${awayPoints}`,
    },
  });
}

/** Holds the comp row while `during` runs, and commits once another query is waiting on a lock. */
async function whileCompIsLocked<T>(
  compId: string,
  start: () => Promise<T>,
  during: (tx: Prisma.TransactionClient) => Promise<unknown>
): Promise<T> {
  let started!: Promise<T>;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "TippingComp" WHERE "id" = ${compId} FOR UPDATE`;
    await during(tx);
    started = start();
    started.catch(() => undefined);
    await vi.waitFor(
      async () => {
        const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        expect(waiting).toBeGreaterThan(0);
      },
      { timeout: 4_000, interval: 20 }
    );
  });
  return started;
}

async function compWith(members: readonly string[]) {
  const created = await createTippingComp({
    userId: OWNER,
    name: 'Race comp',
    displayName: 'Robbo',
    season: SEASON,
  });
  if (!created.ok) throw new Error(created.message);
  for (const userId of members) {
    await joinTippingComp({ userId, code: created.data.inviteCode, displayName: userId });
  }
  return created.data.id;
}

const ownership = (compId: string) =>
  prisma.tippingComp.findUnique({
    where: { id: compId },
    select: { ownerId: true, members: { select: { userId: true }, orderBy: { joinedAt: 'asc' } } },
  });

describe('tipping comps', () => {
  beforeEach(async () => {
    await cleanup();
    await seed();
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('creates a comp, joins it from a pasted link, and lists it for both members', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'Office tipping',
      displayName: 'Robbo',
      season: SEASON,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.inviteCode).toMatch(/^[A-Z2-9]{8}$/);

    const joined = await joinTippingComp({
      userId: MEMBER,
      code: `https://fantasy.statly.com.au/tipping/comps/join?code=${created.data.inviteCode.toLowerCase()}`,
      displayName: 'Jess',
    });
    expect(joined).toMatchObject({ ok: true, data: { id: created.data.id } });

    const again = await joinTippingComp({
      userId: MEMBER,
      code: created.data.inviteCode,
      displayName: 'Jess',
    });
    expect(again).toMatchObject({
      ok: false,
      code: 'already-member',
      compId: created.data.id,
    });

    const mine = await loadMyTippingComps({ userId: MEMBER });
    expect(mine.map((comp) => [comp.name, comp.memberCount, comp.isOwner])).toEqual([
      ['Office tipping', 2, false],
    ]);
  });

  it('lets only the owner change the comp, and locks the rules once the season starts', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'Pub comp',
      displayName: 'Robbo',
      season: SEASON,
    });
    if (!created.ok) throw new Error('create failed');
    await joinTippingComp({ userId: MEMBER, code: created.data.inviteCode, displayName: 'Jess' });

    expect(
      await updateTippingComp({ userId: MEMBER, compId: created.data.id, name: 'Mine now' })
    ).toMatchObject({
      ok: false,
      code: 'not-owner',
    });
    expect(
      await updateTippingComp({
        userId: OWNER,
        compId: created.data.id,
        missedTip: 'NONE',
        perfectRoundBonus: 2,
      })
    ).toMatchObject({ ok: true });

    await playFirstMatch(90, 70);
    expect(
      await updateTippingComp({ userId: OWNER, compId: created.data.id, missedTip: 'AWAY' })
    ).toMatchObject({ ok: false, code: 'rules-locked' });
    expect(
      await updateTippingComp({ userId: OWNER, compId: created.data.id, name: 'Pub comp 2027' })
    ).toMatchObject({ ok: true });
  });

  it('rotates the code when a member is removed, so the old code no longer works', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'Family',
      displayName: 'Robbo',
      season: SEASON,
    });
    if (!created.ok) throw new Error('create failed');
    await joinTippingComp({ userId: MEMBER, code: created.data.inviteCode, displayName: 'Jess' });

    const removed = await removeTippingMember({
      userId: OWNER,
      compId: created.data.id,
      memberUserId: MEMBER,
    });
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.data.inviteCode).not.toBe(created.data.inviteCode);
    expect(
      await joinTippingComp({ userId: MEMBER, code: created.data.inviteCode, displayName: 'Jess' })
    ).toMatchObject({
      ok: false,
      code: 'not-found',
    });
  });

  it('keeps the owner in while others remain, then deletes the comp when the owner leaves last', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'Solo',
      displayName: 'Robbo',
      season: SEASON,
    });
    if (!created.ok) throw new Error('create failed');
    await joinTippingComp({ userId: MEMBER, code: created.data.inviteCode, displayName: 'Jess' });
    expect(await leaveTippingComp({ userId: OWNER, compId: created.data.id })).toMatchObject({
      ok: false,
      code: 'owner-cannot-leave',
    });
    expect(await leaveTippingComp({ userId: MEMBER, compId: created.data.id })).toMatchObject({
      ok: true,
    });
    expect(await leaveTippingComp({ userId: OWNER, compId: created.data.id })).toMatchObject({
      ok: true,
      data: { deletedComp: true },
    });
    expect(await prisma.tippingComp.count({ where: { id: created.data.id } })).toBe(0);
  });

  it('scores the ladder from the current result and hides open tips from other members', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'Ladder',
      displayName: 'Robbo',
      season: SEASON,
      missedTip: 'AWAY',
    });
    if (!created.ok) throw new Error('create failed');
    await joinTippingComp({ userId: MEMBER, code: created.data.inviteCode, displayName: 'Jess' });

    await saveTips({
      userId: OWNER,
      season: SEASON,
      round: 1,
      tips: [
        { matchUid: PLAYED, pickedClub: 'Geelong', margin: 10 },
        { matchUid: OPEN, pickedClub: 'Carlton', margin: null },
      ],
    });
    // The member never tips the played match; the comp's away rule gives them Hawthorn.
    await saveTips({
      userId: MEMBER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: OPEN, pickedClub: 'Richmond', margin: null }],
    });
    await playFirstMatch(90, 70);

    const view = await loadTippingCompView({ userId: MEMBER, compId: created.data.id });
    expect(view).not.toBeNull();
    if (!view) return;
    expect(view.ladder.map((row) => [row.name, row.rank, row.points, row.marginError])).toEqual([
      ['Robbo', 1, 1, 10],
      ['Jess', 2, 0, 20],
    ]);
    const robbo = view.roundPicks.find((row) => row.name === 'Robbo');
    expect(robbo?.picks[PLAYED]).toMatchObject({ pickedClub: 'Geelong', outcome: 'correct' });
    // Carlton v Richmond has not started: nobody's pick for it is in the view.
    expect(robbo?.picks[OPEN]).toBeUndefined();
    expect(view.roundPicks.find((row) => row.name === 'Jess')?.picks[PLAYED]).toMatchObject({
      pickedClub: 'Hawthorn',
      auto: true,
      outcome: 'wrong',
    });

    // A corrected result supersedes the stored one and the ladder follows it.
    const original = await prisma.aflMatchResult.findFirstOrThrow({ where: { season: SEASON } });
    // As etl/resultStore.ts does: point the old row at the new id first (the key is deferred).
    const correctedId = 'tipping-int-corrected-result';
    await prisma.$transaction(async (tx) => {
      await tx.aflMatchResult.update({
        where: { id: original.id },
        data: { supersededById: correctedId, supersedeReason: 'test correction' },
      });
      await tx.aflMatchResult.create({
        data: {
          id: correctedId,
          season: SEASON,
          round: 1,
          matchId: '1903001',
          matchUid: PLAYED,
          homeClub: 'Geelong',
          awayClub: 'Hawthorn',
          homePoints: 70,
          awayPoints: 90,
          margin: -20,
          status: 'FINAL',
          fetchedAt: new Date(),
          contentHash: 'hash-corrected',
        },
      });
    });
    const corrected = await loadTippingCompView({ userId: MEMBER, compId: created.data.id });
    expect(corrected?.ladder.map((row) => [row.name, row.points])).toEqual([
      ['Jess', 1],
      ['Robbo', 0],
    ]);
  });

  it('gives nothing for a missed tip unless the owner chooses otherwise', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'No freebies',
      displayName: 'Robbo',
      season: SEASON,
    });
    if (!created.ok) throw new Error('create failed');
    // The away club wins, so the old away-team default would have paid a point.
    await playFirstMatch(70, 90);

    const view = await loadTippingCompView({ userId: OWNER, compId: created.data.id });
    expect(view?.comp.missedTip).toBe('NONE');
    expect(view?.ladder[0]).toMatchObject({ points: 0 });
    expect(view?.roundPicks[0]?.picks[PLAYED]).toMatchObject({
      pickedClub: null,
      auto: false,
      outcome: 'missed',
    });
  });

  it('tells only the owner who is still to tip, and never which match', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'Chasing',
      displayName: 'Robbo',
      season: SEASON,
    });
    if (!created.ok) throw new Error('create failed');
    const compId = created.data.id;
    await joinTippingComp({ userId: MEMBER, code: created.data.inviteCode, displayName: 'Jess' });
    await saveTips({
      userId: MEMBER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: OPEN, pickedClub: 'Richmond', margin: null }],
    });

    const owner = await loadTippingCompView({ userId: OWNER, compId });
    expect(owner?.stillToTip).toEqual([
      { userId: OWNER, name: 'Robbo', matches: 2 },
      { userId: MEMBER, name: 'Jess', matches: 1 },
    ]);
    expect(await loadTippingCompView({ userId: MEMBER, compId })).not.toHaveProperty('stillToTip');

    // A match that has started is a missed tip, not one still to enter.
    await playFirstMatch(90, 70);
    const later = await loadTippingCompView({ userId: OWNER, compId });
    expect(later?.stillToTip).toEqual([{ userId: OWNER, name: 'Robbo', matches: 1 }]);
  });

  it('lets a member change their own name in one comp, and nobody outside it', async () => {
    const make = (name: string) =>
      createTippingComp({ userId: OWNER, name, displayName: 'Robert Smith', season: SEASON });
    const [office, family] = [await make('Office'), await make('Family')];
    if (!office.ok || !family.ok) throw new Error('create failed');

    expect(
      await renameTippingMember({
        userId: OWNER,
        compId: office.data.id,
        displayName: '  Big   Bob ',
      })
    ).toEqual({ ok: true, data: { displayName: 'Big Bob' } });
    const nameIn = async (compId: string) =>
      (await loadTippingCompView({ userId: OWNER, compId }))?.ladder[0]?.name;
    expect(await nameIn(office.data.id)).toBe('Big Bob');
    expect(await nameIn(family.data.id)).toBe('Robert Smith');

    expect(
      await renameTippingMember({ userId: OWNER, compId: office.data.id, displayName: '   ' })
    ).toMatchObject({ ok: false, code: 'invalid-input' });
    expect(
      await renameTippingMember({ userId: OUTSIDER, compId: office.data.id, displayName: 'Me' })
    ).toMatchObject({ ok: false, code: 'not-found' });

    await joinTippingComp({ userId: MEMBER, code: office.data.inviteCode, displayName: 'Jess' });
    expect(
      await renameTippingMember({ userId: MEMBER, compId: office.data.id, displayName: 'big bob' })
    ).toMatchObject({ ok: false, code: 'name-taken' });
    // An outsider learns nothing about the names in it.
    expect(
      await renameTippingMember({
        userId: OUTSIDER,
        compId: office.data.id,
        displayName: 'Big Bob',
      })
    ).toMatchObject({ ok: false, code: 'not-found' });
  });

  it('shows the comp to members only', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'Private',
      displayName: 'Robbo',
      season: SEASON,
    });
    if (!created.ok) throw new Error('create failed');
    expect(await loadTippingCompView({ userId: OUTSIDER, compId: created.data.id })).toBeNull();
  });

  it('shows the tip split only for matches that have locked', async () => {
    await saveTips({
      userId: OWNER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: PLAYED, pickedClub: 'Geelong', margin: 5 }],
    });
    await saveTips({
      userId: MEMBER,
      season: SEASON,
      round: 1,
      tips: [
        { matchUid: PLAYED, pickedClub: 'Hawthorn', margin: 5 },
        { matchUid: OPEN, pickedClub: 'Carlton', margin: null },
      ],
    });
    await playFirstMatch(90, 70);

    const round = await loadTippingRound({ userId: OWNER, season: SEASON, round: 1 });
    const played = round?.matches.find((m) => m.matchUid === PLAYED);
    const open = round?.matches.find((m) => m.matchUid === OPEN);
    expect(played?.split).toEqual({ home: 1, away: 1, total: 2 });
    expect(open?.split).toBeNull();
    expect(played).toMatchObject({ outcome: 'correct', isMarginMatch: true });
  });

  it('hands a deleted owner’s comp to the next tipster, and deletes it with the last one', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'Handover comp',
      displayName: 'Robbo',
      season: SEASON,
    });
    if (!created.ok) throw new Error('comp not created');
    await joinTippingComp({ userId: MEMBER, code: created.data.inviteCode, displayName: 'Jess' });
    await saveTips({
      userId: OWNER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: OPEN, pickedClub: 'Carlton', margin: null }],
    });

    await expect(deleteAccountForUser(OWNER)).resolves.toMatchObject({ prismaOutcome: 'deleted' });
    const comp = await prisma.tippingComp.findUnique({ where: { id: created.data.id } });
    expect(comp?.ownerId).toBe(MEMBER);
    expect(await prisma.tip.count({ where: { userId: OWNER } })).toBe(0);

    await deleteAccountForUser(MEMBER);
    expect(await prisma.tippingComp.count({ where: { id: created.data.id } })).toBe(0);
  });

  it('passes over an heir who is leaving as the owner deletes their account', async () => {
    const compId = await compWith([MEMBER, THIRD]);
    await whileCompIsLocked(
      compId,
      () => deleteAccountForUser(OWNER),
      (tx) => tx.tippingCompMember.deleteMany({ where: { compId, userId: MEMBER } })
    );
    expect(await ownership(compId)).toEqual({ ownerId: THIRD, members: [{ userId: THIRD }] });
  });

  it('judges a leave or a removal by who owns the comp once it has the lock', async () => {
    const compId = await compWith([MEMBER, THIRD]);
    const passOn = (tx: Prisma.TransactionClient) =>
      tx.tippingComp.update({ where: { id: compId }, data: { ownerId: MEMBER } });
    await expect(
      whileCompIsLocked(compId, () => leaveTippingComp({ userId: MEMBER, compId }), passOn)
    ).resolves.toMatchObject({ ok: false, code: 'owner-cannot-leave' });
    await prisma.tippingComp.update({ where: { id: compId }, data: { ownerId: OWNER } });
    await expect(
      whileCompIsLocked(
        compId,
        () => removeTippingMember({ userId: OWNER, compId, memberUserId: MEMBER }),
        passOn
      )
    ).resolves.toMatchObject({ ok: false, code: 'not-owner' });
    expect((await ownership(compId))?.members.map((member) => member.userId)).toContain(MEMBER);
  });

  it('never leaves a comp to someone outside it, whoever goes at the same moment', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await cleanup();
      await seed();
      const compId = await compWith([MEMBER, THIRD]);
      const gone = await Promise.allSettled([
        deleteAccountForUser(OWNER),
        attempt % 2 ? leaveTippingComp({ userId: MEMBER, compId }) : deleteAccountForUser(MEMBER),
      ]);
      expect(gone.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
      const comp = await ownership(compId);
      expect(comp?.members.map((member) => member.userId)).toContain(comp?.ownerId);
    }
  });

  it('gives no ladder rank until the season has a result', async () => {
    const created = await createTippingComp({
      userId: OWNER,
      name: 'Office tipping',
      displayName: 'Robbo',
      season: SEASON,
      jokerEnabled: true,
    });
    if (!created.ok) throw new Error('unreachable');
    const ladderRanks = async () =>
      (await loadTippingCompView({ userId: OWNER, compId: created.data.id }))?.ladder.map(
        (row) => row.rank
      );
    await expect(loadMyTippingComps({ userId: OWNER })).resolves.toMatchObject([
      { myRank: null, jokerEnabled: true },
    ]);
    await expect(ladderRanks()).resolves.toEqual([null]);

    await playFirstMatch(100, 80);
    await expect(loadMyTippingComps({ userId: OWNER })).resolves.toMatchObject([{ myRank: 1 }]);
    await expect(ladderRanks()).resolves.toEqual([1]);
  });

  it('puts a comp made in the off-season on the next season', async () => {
    const offSeason = {
      aflMatch: {
        findFirst: async (args: { where?: unknown }) => (args.where ? null : { season: 2026 }),
      },
    } as unknown as Parameters<typeof currentTippingSeason>[1];
    await expect(currentTippingSeason(new Date(), offSeason)).resolves.toBe(2026);
    await expect(currentTippingSeason(new Date(), offSeason, 'next')).resolves.toBe(2027);
  });

  describe('renewing for next season', () => {
    const NEXT = SEASON + 1;

    async function compWithMember(name = 'Office tipping') {
      const created = await createTippingComp({
        userId: OWNER,
        name,
        displayName: 'Robbo',
        season: SEASON,
        missedTip: 'NONE',
        perfectRoundBonus: 3,
        jokerEnabled: true,
      });
      if (!created.ok) throw new Error('create failed');
      await joinTippingComp({ userId: MEMBER, code: created.data.inviteCode, displayName: 'Jess' });
      return created.data;
    }

    it('starts a new comp with the same rules and members, and keeps the old one as history', async () => {
      const old = await compWithMember();
      const renewed = await renewTippingComp({ userId: OWNER, compId: old.id, season: NEXT });
      expect(renewed).toMatchObject({ ok: true, data: { season: NEXT, created: true } });
      if (!renewed.ok) return;
      expect(renewed.data.id).not.toBe(old.id);
      expect(renewed.data.inviteCode).not.toBe(old.inviteCode);

      const next = await prisma.tippingComp.findUniqueOrThrow({
        where: { id: renewed.data.id },
        include: { members: { orderBy: { joinedAt: 'asc' } } },
      });
      expect(next).toMatchObject({
        name: 'Office tipping',
        ownerId: OWNER,
        season: NEXT,
        missedTip: 'NONE',
        perfectRoundBonus: 3,
        jokerEnabled: true,
        renewedFromCompId: old.id,
      });
      const oldMembers = await prisma.tippingCompMember.findMany({
        where: { compId: old.id },
        orderBy: { joinedAt: 'asc' },
      });
      expect(next.members.map((m) => [m.userId, m.displayName, m.joinedAt.getTime()])).toEqual(
        oldMembers.map((m) => [m.userId, m.displayName, m.joinedAt.getTime()])
      );
      expect(await prisma.tippingComp.findUnique({ where: { id: old.id } })).toMatchObject({
        season: SEASON,
        inviteCode: old.inviteCode,
      });

      // Each comp links to the other for a member, and the hub lists the new season first.
      const oldView = await loadTippingCompView({ userId: MEMBER, compId: old.id });
      expect(oldView?.renewal).toMatchObject({
        nextSeason: null,
        continuesIn: { season: NEXT, compId: renewed.data.id },
      });
      const newView = await loadTippingCompView({ userId: MEMBER, compId: renewed.data.id });
      expect(newView?.renewal?.carriedFrom).toEqual({ season: SEASON, compId: old.id });
      const hub = await loadMyTippingComps({ userId: MEMBER });
      expect(hub.map((c) => c.id)).toEqual([renewed.data.id, old.id]);

      // Rules on the new season stay editable until it starts.
      expect(
        await updateTippingComp({ userId: OWNER, compId: renewed.data.id, missedTip: 'HOME' })
      ).toMatchObject({ ok: true });
    });

    it('takes a new name, and refuses anyone but the owner', async () => {
      const old = await compWithMember();
      expect(
        await renewTippingComp({ userId: MEMBER, compId: old.id, season: NEXT })
      ).toMatchObject({ ok: false, code: 'not-owner' });
      expect(
        await renewTippingComp({ userId: OUTSIDER, compId: old.id, season: NEXT })
      ).toMatchObject({ ok: false, code: 'not-owner' });
      expect(
        await renewTippingComp({ userId: OWNER, compId: 'no-such-comp', season: NEXT })
      ).toMatchObject({ ok: false, code: 'not-found' });
      expect(
        await renewTippingComp({ userId: OWNER, compId: old.id, name: '  ', season: NEXT })
      ).toMatchObject({ ok: false, code: 'invalid-input' });

      const renewed = await renewTippingComp({
        userId: OWNER,
        compId: old.id,
        name: 'Office tipping 1904',
        season: NEXT,
      });
      if (!renewed.ok) throw new Error('renew failed');
      expect(await prisma.tippingComp.findUnique({ where: { id: renewed.data.id } })).toMatchObject(
        { name: 'Office tipping 1904' }
      );
    });

    it('waits until the comp’s season is no longer the one tipping is on', async () => {
      const old = await compWithMember();
      expect(
        await renewTippingComp({ userId: OWNER, compId: old.id, season: SEASON })
      ).toMatchObject({ ok: false, code: 'season-not-over' });
      expect(await prisma.tippingComp.count({ where: { renewedFromCompId: old.id } })).toBe(0);
    });

    it('opens once the Grand Final has a result, not in a gap before the next final is listed', async () => {
      const list = (round: number, start: string, games: [string, string][]) =>
        prisma.aflMatch.createMany({
          data: games.map(([home, away]) => ({
            matchUid:
              `${LAST_SEASON}-R${round}-${home.slice(0, 3)}-${away.slice(0, 3)}`.toUpperCase(),
            season: LAST_SEASON,
            roundNumber: round,
            homeTeam: home,
            awayTeam: away,
            venue: 'M.C.G.',
            startTimeUtc: new Date(start),
            status: 'final' as const,
            confirmedByeTeamsJson: [],
          })),
        });
      const next = async (compId: string, now: Date) => {
        const view = await loadTippingCompView({ userId: OWNER, compId, now });
        expect(view?.finished).toBe(view?.renewal?.nextSeason != null);
        expect(view?.lastHomeAwayRound).toBe(24);
        const made = await createTippingComp({ userId: THIRD, name: 'New', displayName: 'T', now });
        return [view?.renewal?.nextSeason, made.ok && made.data.season];
      };
      await list(24, '2098-08-24T06:00:00Z', [
        ['Geelong', 'Hawthorn'],
        ['Carlton', 'Richmond'],
        ['Sydney', 'Collingwood'],
      ]);
      const comp = await createTippingComp({
        userId: OWNER,
        name: 'Office',
        displayName: 'Robbo',
        season: LAST_SEASON,
      });
      if (!comp.ok) throw new Error(comp.message);
      const compId = comp.data.id;
      const roundOver = new Date('2098-08-24T12:00:00Z');
      expect(await next(compId, roundOver)).toEqual([null, LAST_SEASON]);
      expect(await renewTippingComp({ userId: OWNER, compId, now: roundOver })).toMatchObject({
        ok: false,
        code: 'season-not-over',
      });

      await list(28, '2098-09-27T04:30:00Z', [['Geelong', 'Carlton']]);
      const siren = new Date('2098-09-27T07:30:00Z');
      expect(await next(compId, siren)).toEqual([null, LAST_SEASON]);
      await prisma.aflMatchResult.create({
        data: {
          season: LAST_SEASON,
          round: 28,
          matchId: '2098028',
          matchUid: `${LAST_SEASON}-R28-GEE-CAR`,
          homeClub: 'Geelong',
          awayClub: 'Carlton',
          homePoints: 90,
          awayPoints: 80,
          margin: 10,
          status: 'FINAL',
          fetchedAt: new Date(),
          contentHash: 'hash-2098',
        },
      });
      expect(await next(compId, siren)).toEqual([LAST_SEASON + 1, LAST_SEASON + 1]);
      // The winner is named now, so nobody can join with tips already in and pass them.
      const code = comp.data.inviteCode;
      expect(
        await joinTippingComp({ userId: MEMBER, code, displayName: 'Late', now: siren })
      ).toMatchObject({ ok: false, code: 'season-over' });
      const done = await loadTippingCompView({ userId: OWNER, compId, now: siren });
      expect(done?.comp.inviteCode).toBeNull();
      expect(await renewTippingComp({ userId: OWNER, compId, now: siren })).toMatchObject({
        ok: true,
        data: { season: LAST_SEASON + 1 },
      });
    });

    it('opens ten days after the last match when the Grand Final has no result', async () => {
      await prisma.aflMatch.create({
        data: {
          matchUid: `${LAST_SEASON}-R28-GEE-CAR`,
          season: LAST_SEASON,
          roundNumber: 28,
          homeTeam: 'Geelong',
          awayTeam: 'Carlton',
          venue: 'M.C.G.',
          startTimeUtc: new Date('2098-09-27T04:30:00Z'),
          status: 'in_progress',
          confirmedByeTeamsJson: [],
        },
      });
      const on = (now: string) => compSeason(new Date(now));
      expect(await on('2098-10-07T04:00:00Z')).toBe(LAST_SEASON);
      expect(await on('2098-10-07T05:00:00Z')).toBe(LAST_SEASON + 1);
    });

    it('renews once, even when asked several times at the same moment', async () => {
      const old = await compWithMember();
      const results = await Promise.all(
        [1, 2, 3].map(() => renewTippingComp({ userId: OWNER, compId: old.id, season: NEXT }))
      );
      const ids = new Set(results.map((r) => (r.ok ? r.data.id : r.code)));
      expect(ids.size).toBe(1);
      expect(results.filter((r) => r.ok && r.data.created)).toHaveLength(1);
      expect(await prisma.tippingComp.count({ where: { renewedFromCompId: old.id } })).toBe(1);
    });

    it('does not carry a tipster who was removed or left, and links them to nothing new', async () => {
      const old = await compWithMember();
      await joinTippingComp({ userId: THIRD, code: old.inviteCode, displayName: 'Kim' });
      const removed = await removeTippingMember({
        userId: OWNER,
        compId: old.id,
        memberUserId: THIRD,
      });
      if (!removed.ok) throw new Error('remove failed');

      const renewed = await renewTippingComp({ userId: OWNER, compId: old.id, season: NEXT });
      if (!renewed.ok) throw new Error('renew failed');
      const carried = await prisma.tippingCompMember.findMany({
        where: { compId: renewed.data.id },
        select: { userId: true },
      });
      expect(carried.map((m) => m.userId).sort()).toEqual([MEMBER, OWNER].sort());

      await leaveTippingComp({ userId: MEMBER, compId: renewed.data.id });
      const view = await loadTippingCompView({ userId: MEMBER, compId: old.id });
      expect(view?.renewal?.continuesIn).toEqual({ season: NEXT, compId: null });
    });

    it('retires a renewed comp’s code, so nobody joins through it', async () => {
      const old = await compWithMember();
      const renewed = await renewTippingComp({ userId: OWNER, compId: old.id, season: NEXT });
      if (!renewed.ok) throw new Error('renew failed');
      expect(
        await joinTippingComp({ userId: OUTSIDER, code: old.inviteCode, displayName: 'New' })
      ).toMatchObject({ ok: false, code: 'comp-renewed' });
      expect(await prisma.tippingCompMember.count({ where: { compId: old.id } })).toBe(2);
      expect(await prisma.tippingCompMember.count({ where: { compId: renewed.data.id } })).toBe(2);
      const view = await loadTippingCompView({ userId: MEMBER, compId: old.id });
      expect(view?.comp.inviteCode).toBeNull();
    });

    it('keeps a tipster removed from the renewal out, even with last season’s code', async () => {
      const old = await compWithMember();
      const renewed = await renewTippingComp({ userId: OWNER, compId: old.id, season: NEXT });
      if (!renewed.ok) throw new Error('renew failed');
      const removed = await removeTippingMember({
        userId: OWNER,
        compId: renewed.data.id,
        memberUserId: MEMBER,
      });
      if (!removed.ok) throw new Error('remove failed');

      expect(
        await joinTippingComp({ userId: MEMBER, code: old.inviteCode, displayName: 'Jess' })
      ).toMatchObject({ ok: false, code: 'already-member', compId: old.id });
      expect(
        await prisma.tippingCompMember.count({
          where: { compId: renewed.data.id, userId: MEMBER },
        })
      ).toBe(0);
    });

    it('answers an owner who is no longer in the renewal with a conflict', async () => {
      const old = await compWithMember();
      await joinTippingComp({ userId: THIRD, code: old.inviteCode, displayName: 'Kim' });
      const renewed = await renewTippingComp({ userId: OWNER, compId: old.id, season: NEXT });
      if (!renewed.ok) throw new Error('renew failed');
      await leaveTippingComp({ userId: MEMBER, compId: renewed.data.id });

      // The owner's account goes: the old comp passes to MEMBER, the renewal to THIRD.
      await deleteAccountForUser(OWNER);
      expect((await prisma.tippingComp.findUniqueOrThrow({ where: { id: old.id } })).ownerId).toBe(
        MEMBER
      );
      expect(
        (await prisma.tippingComp.findUniqueOrThrow({ where: { id: renewed.data.id } })).ownerId
      ).toBe(THIRD);
      expect(
        await renewTippingComp({ userId: MEMBER, compId: old.id, season: NEXT })
      ).toMatchObject({ ok: false, code: 'already-renewed' });
    });

    it('locks the carried rules when the new season has already started', async () => {
      const created = await createTippingComp({
        userId: OWNER,
        name: 'Late renewal',
        displayName: 'Robbo',
        season: SEASON - 1,
      });
      if (!created.ok) throw new Error('create failed');
      const renewed = await renewTippingComp({
        userId: OWNER,
        compId: created.data.id,
        season: SEASON,
      });
      if (!renewed.ok) throw new Error('renew failed');
      await playFirstMatch(90, 70);
      expect(
        await updateTippingComp({ userId: OWNER, compId: renewed.data.id, missedTip: 'HOME' })
      ).toMatchObject({ ok: false, code: 'rules-locked' });
    });

    it('renews again once the renewal is deleted, and keeps a renewal whose old comp is deleted', async () => {
      const old = await compWithMember();
      const first = await renewTippingComp({ userId: OWNER, compId: old.id, season: NEXT });
      if (!first.ok) throw new Error('renew failed');
      await prisma.tippingComp.delete({ where: { id: first.data.id } });

      const second = await renewTippingComp({ userId: OWNER, compId: old.id, season: NEXT });
      expect(second).toMatchObject({ ok: true, data: { created: true } });
      if (!second.ok) return;

      await prisma.tippingComp.delete({ where: { id: old.id } });
      expect(
        await prisma.tippingComp.findUniqueOrThrow({ where: { id: second.data.id } })
      ).toMatchObject({ renewedFromCompId: null });
      const view = await loadTippingCompView({ userId: OWNER, compId: second.data.id });
      expect(view?.renewal?.carriedFrom).toBeNull();
    });

    it('caps the comps an owner runs per season, also against a create and a renew at once', async () => {
      const old = await compWithMember();
      for (let i = 1; i < MAX_COMPS_OWNED; i += 1) {
        const made = await createTippingComp({
          userId: OWNER,
          name: `Next ${i}`,
          displayName: 'Robbo',
          season: NEXT,
        });
        if (!made.ok) throw new Error(`create ${i} failed`);
      }
      // One slot left in the next season; the comp from this season does not count against it.
      const [created, renewed] = await Promise.all([
        createTippingComp({ userId: OWNER, name: 'Last', displayName: 'Robbo', season: NEXT }),
        renewTippingComp({ userId: OWNER, compId: old.id, season: NEXT }),
      ]);
      const outcomes = [created, renewed].map((r) => (r.ok ? 'ok' : r.code)).sort();
      expect(outcomes).toEqual(['ok', 'too-many-comps']);
      expect(await prisma.tippingComp.count({ where: { ownerId: OWNER, season: NEXT } })).toBe(
        MAX_COMPS_OWNED
      );
      // Eleven comps in all, but this season still has room.
      expect(
        await createTippingComp({
          userId: OWNER,
          name: 'This year',
          displayName: 'Robbo',
          season: SEASON,
        })
      ).toMatchObject({ ok: true });
    });
  });
});
