/**
 * Tipping comps against the migrated PostgreSQL schema: create, join by code (a pasted link too),
 * owner-only changes, rules that lock once the season starts, removal that rotates the code, and a
 * ladder that scores from the current official result, applies the comp's missed-tip rule, and never
 * shows another member's tip before that match locks.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import {
  createTippingComp,
  joinTippingComp,
  leaveTippingComp,
  removeTippingMember,
  updateTippingComp,
} from '@/server/tipping/compCommands';
import { currentTippingSeason } from '@/server/tipping/fixture';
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
const USERS = [OWNER, MEMBER, OUTSIDER];

const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000);
const PLAYED = `${SEASON}-R1-GEE-HAW`;
const OPEN = `${SEASON}-R1-CAR-RIC`;

async function cleanup() {
  await prisma.tippingComp.deleteMany({ where: { ownerId: { in: USERS } } });
  await prisma.tip.deleteMany({ where: { season: SEASON } });
  await prisma.$executeRaw`DELETE FROM "AflMatchResult" WHERE "season" = ${SEASON}`;
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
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
    expect(again).toMatchObject({ ok: false, code: 'already-member' });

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

  it('puts a comp made in the off-season on the next season', async () => {
    const offSeason = {
      aflMatch: {
        findFirst: async (args: { where?: unknown }) => (args.where ? null : { season: 2026 }),
      },
    } as unknown as Parameters<typeof currentTippingSeason>[1];
    await expect(currentTippingSeason(new Date(), offSeason)).resolves.toBe(2026);
    await expect(currentTippingSeason(new Date(), offSeason, 'next')).resolves.toBe(2027);
  });
});
