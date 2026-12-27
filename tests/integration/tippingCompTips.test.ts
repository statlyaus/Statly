/**
 * Different tips in one comp, against the migrated PostgreSQL schema: a comp follows the usual tips
 * until a match is changed there, a change counts in that comp alone, and nothing done afterwards
 * (switching off, leaving, rejoining, being removed) touches a match that has started.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import {
  createTippingComp,
  joinTippingComp,
  leaveTippingComp,
  removeTippingMember,
  renewTippingComp,
  setOwnTippingTips,
} from '@/server/tipping/compCommands';
import {
  loadMyTippingComps,
  loadTippingCompView,
  loadTippingRound,
} from '@/server/tipping/readModels';
import { saveTips, type TipInput } from '@/server/tipping/tipCommands';

vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { deleteUser: vi.fn() },
  firebaseAdminIsDisabled: () => true,
}));

const SEASON = 1911;
const ANN = 'comp-tips-ann';
const BOB = 'comp-tips-bob';
const USERS = [ANN, BOB];
const FIRST = `${SEASON}-R1-GEE-HAW`;
const SECOND = `${SEASON}-R1-CAR-RIC`;
const hours = (count: number) => new Date(Date.now() + count * 3_600_000);

async function cleanup() {
  await prisma.tippingComp.deleteMany({ where: { ownerId: { in: USERS } } });
  await prisma.tippingCompTip.deleteMany({ where: { userId: { in: USERS } } });
  await prisma.tip.deleteMany({ where: { season: SEASON } });
  await prisma.$executeRaw`DELETE FROM "AflMatchResult" WHERE "season" = ${SEASON}`;
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.user.deleteMany({ where: { id: { in: USERS } } });
}

const match = (matchUid: string, homeTeam: string, awayTeam: string, startTimeUtc: Date) => ({
  matchUid,
  season: SEASON,
  roundNumber: 1,
  homeTeam,
  awayTeam,
  venue: 'M.C.G.',
  startTimeUtc,
  status: 'scheduled' as const,
  confirmedByeTeamsJson: [],
});

const tip = (matchUid: string, pickedClub: string, margin: number | null = null): TipInput => ({
  matchUid,
  pickedClub,
  margin,
});
const save = (tips: readonly TipInput[], compId?: string, userId = ANN) =>
  saveTips({ userId, season: SEASON, round: 1, tips, compId });

async function comp(ownTips: boolean, name = 'Work comp') {
  const made = await createTippingComp({
    userId: ANN,
    name,
    displayName: 'Ann',
    season: SEASON,
    ownTips,
  });
  if (!made.ok) throw new Error(made.message);
  return made.data;
}

/** Starts the first match and records Geelong winning it by ten points. */
async function playFirst() {
  await prisma.aflMatch.update({
    where: { matchUid: FIRST },
    data: { startTimeUtc: hours(-3), status: 'final' },
  });
  await prisma.aflMatchResult.create({
    data: {
      season: SEASON,
      round: 1,
      matchId: '1911001',
      matchUid: FIRST,
      homeClub: 'Geelong',
      awayClub: 'Hawthorn',
      homePoints: 80,
      awayPoints: 70,
      margin: 10,
      status: 'FINAL',
      fetchedAt: new Date(),
      contentHash: 'comp-tips-first',
    },
  });
}

async function points(compId: string, viewer = ANN) {
  const view = await loadTippingCompView({ userId: viewer, compId });
  return view?.ladder.find((row) => row.userId === ANN)?.points;
}
const own = () =>
  prisma.tippingCompTip.findMany({
    where: { userId: ANN },
    orderBy: { matchUid: 'asc' },
    select: { matchUid: true, pickedClub: true, margin: true },
  });

describe('different tips in one comp', () => {
  beforeEach(async () => {
    await cleanup();
    await prisma.aflMatch.createMany({
      data: [
        match(FIRST, 'Geelong', 'Hawthorn', hours(1)),
        match(SECOND, 'Carlton', 'Richmond', hours(48)),
      ],
    });
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('starts on the usual tips and scores a changed match in that comp alone', async () => {
    const work = await comp(true);
    const family = await comp(false, 'Family comp');
    await save([tip(FIRST, 'Hawthorn', 5), tip(SECOND, 'Carlton')]);

    const before = await loadTippingRound({ userId: ANN, compId: work.id });
    expect(before).toMatchObject({ season: SEASON, comp: { id: work.id, name: 'Work comp' } });
    expect(before?.matches[0]).toMatchObject({
      myTip: { pickedClub: 'Hawthorn', margin: 5 },
      usualTip: { pickedClub: 'Hawthorn', margin: 5 },
    });

    expect(await save([tip(FIRST, 'Geelong', 5)], work.id)).toMatchObject({ ok: true });
    const usual = await loadTippingRound({ userId: ANN, season: SEASON, round: 1 });
    expect(usual?.matches[0]?.myTip?.pickedClub).toBe('Hawthorn');
    expect(usual?.matches[0]).not.toHaveProperty('usualTip');

    await playFirst();
    expect(await points(work.id)).toBe(1);
    expect(await points(family.id)).toBe(0);
    const summaries = await loadMyTippingComps({ userId: ANN });
    expect(summaries.map((c) => [c.name, c.ownTips, c.myPoints])).toEqual(
      expect.arrayContaining([
        ['Work comp', true, 1],
        ['Family comp', false, 0],
      ])
    );
  });

  it('keeps following the usual tip on every match that is not changed', async () => {
    const work = await comp(true);
    await save([tip(SECOND, 'Carlton')], work.id);
    await save([tip(FIRST, 'Hawthorn', 5), tip(SECOND, 'Richmond')]);
    const view = await loadTippingRound({ userId: ANN, compId: work.id });
    expect(view?.matches.map((m) => m.myTip?.pickedClub)).toEqual(['Hawthorn', 'Carlton']);
  });

  it('drops a tip changed back to the usual one, so the comp follows it again', async () => {
    const work = await comp(true);
    await save([tip(FIRST, 'Geelong', 20)]);
    await save([tip(FIRST, 'Geelong', 30)], work.id);
    expect(await own()).toEqual([{ matchUid: FIRST, pickedClub: 'Geelong', margin: 30 }]);
    const back = await save([tip(FIRST, 'Geelong', 20)], work.id);
    expect(back).toMatchObject({ ok: true, saved: [{ matchUid: FIRST }] });
    expect(await own()).toEqual([]);
  });

  it('drops the tip stored before a home and away swap too', async () => {
    const work = await comp(true);
    await save([tip(SECOND, 'Carlton')]);
    await save([tip(SECOND, 'Richmond')], work.id);
    const swapped = `${SEASON}-R1-RIC-CAR`;
    await prisma.aflMatch.create({ data: match(swapped, 'Richmond', 'Carlton', hours(48)) });
    await prisma.aflMatch.update({
      where: { matchUid: SECOND },
      data: { lastUpdatedAt: hours(-72) },
    });
    const before = await loadTippingRound({ userId: ANN, compId: work.id });
    expect(before?.matches.map((m) => m.matchUid)).toEqual([FIRST, swapped]);
    expect(before?.matches[1]?.myTip?.pickedClub).toBe('Richmond');
    expect(await save([tip(swapped, 'Carlton')], work.id)).toMatchObject({ ok: true });
    expect(await own()).toEqual([]);
  });

  it('refuses a comp tip after the bounce, and margins off the margin match', async () => {
    const work = await comp(true);
    await playFirst();
    expect(await save([tip(FIRST, 'Geelong', 5)], work.id)).toMatchObject({
      ok: true,
      saved: [],
      refused: [{ matchUid: FIRST, reason: 'locked' }],
    });
    expect(await save([tip(SECOND, 'Carlton', 5)], work.id)).toMatchObject({
      ok: false,
      code: 'margin-not-allowed',
    });
  });

  it('refuses someone outside the comp, a comp on usual tips and another season', async () => {
    const work = await comp(true);
    const family = await comp(false, 'Family comp');
    const pick = [tip(FIRST, 'Geelong', 5)];
    expect(await save(pick, work.id, BOB)).toMatchObject({ ok: false, code: 'not-found' });
    expect(await save(pick, 'no-such-comp')).toMatchObject({ ok: false, code: 'not-found' });
    expect(await save(pick, family.id)).toMatchObject({ ok: false, code: 'own-tips-off' });
    expect(
      await saveTips({ userId: ANN, season: SEASON + 1, round: 1, tips: pick, compId: work.id })
    ).toMatchObject({ ok: false, code: 'not-found' });
    expect(await loadTippingRound({ userId: BOB, compId: work.id })).toBeNull();
    expect(await loadTippingRound({ userId: ANN, compId: family.id })).toBeNull();
    expect(await setOwnTippingTips({ userId: BOB, compId: work.id, ownTips: true })).toMatchObject({
      ok: false,
      code: 'not-found',
    });
    expect(await setOwnTippingTips({ userId: ANN, compId: work.id, ownTips: 'yes' })).toMatchObject(
      { ok: false, code: 'invalid-input' }
    );
    expect(await own()).toEqual([]);
  });

  it('switching off clears open matches and leaves a started one scored as it was', async () => {
    const work = await comp(true);
    await save([tip(FIRST, 'Hawthorn', 5), tip(SECOND, 'Carlton')]);
    await save([tip(FIRST, 'Geelong', 5), tip(SECOND, 'Richmond')], work.id);
    await playFirst();
    expect(await setOwnTippingTips({ userId: ANN, compId: work.id, ownTips: false })).toEqual({
      ok: true,
      data: { ownTips: false },
    });
    expect(await own()).toEqual([{ matchUid: FIRST, pickedClub: 'Geelong', margin: 5 }]);
    expect(await points(work.id)).toBe(1);
    await setOwnTippingTips({ userId: ANN, compId: work.id, ownTips: true });
    const view = await loadTippingRound({ userId: ANN, compId: work.id });
    expect(view?.matches.map((m) => m.myTip?.pickedClub)).toEqual(['Geelong', 'Carlton']);
  });

  it('keeps an open tip over a usual tip with a margin once the round has started', async () => {
    const work = await comp(true);
    // The second match is first to start, so it takes the margin; then the times change over.
    await prisma.aflMatch.update({
      where: { matchUid: SECOND },
      data: { startTimeUtc: hours(0.5) },
    });
    await save([tip(SECOND, 'Carlton', 20)]);
    await save([tip(SECOND, 'Richmond')], work.id);
    await prisma.aflMatch.update({
      where: { matchUid: SECOND },
      data: { startTimeUtc: hours(48) },
    });
    await playFirst();
    await setOwnTippingTips({ userId: ANN, compId: work.id, ownTips: false });
    expect(await own()).toEqual([{ matchUid: SECOND, pickedClub: 'Richmond', margin: null }]);
  });

  it('says so when a match that kept its tip is postponed and opens again', async () => {
    const work = await comp(true);
    await save([tip(FIRST, 'Hawthorn', 5)]);
    await save([tip(FIRST, 'Geelong', 5)], work.id);
    const start = (at: Date) =>
      prisma.aflMatch.update({ where: { matchUid: FIRST }, data: { startTimeUtc: at } });
    await start(hours(-1));
    await setOwnTippingTips({ userId: ANN, compId: work.id, ownTips: false });
    const myTips = async () =>
      (await loadTippingCompView({ userId: ANN, compId: work.id }))?.myTips;
    expect(await myTips()).toEqual({ own: false, offered: false, kept: [] });

    await start(hours(30));
    expect(await myTips()).toEqual({
      own: false,
      offered: true,
      kept: [
        {
          matchUid: FIRST,
          homeTeam: 'Geelong',
          awayTeam: 'Hawthorn',
          pickedClub: 'Geelong',
          margin: 5,
        },
      ],
    });
    // Choosing different tips again gives them the way out.
    await setOwnTippingTips({ userId: ANN, compId: work.id, ownTips: true });
    await save([tip(FIRST, 'Hawthorn', 5)], work.id);
    expect(await own()).toEqual([]);
  });

  it('refuses to drop a margin from a comp once the round has started', async () => {
    const work = await comp(true);
    await prisma.aflMatch.update({
      where: { matchUid: SECOND },
      data: { startTimeUtc: hours(0.5) },
    });
    await save([tip(SECOND, 'Carlton', 20)]);
    await prisma.aflMatch.update({
      where: { matchUid: SECOND },
      data: { startTimeUtc: hours(48) },
    });
    await playFirst();
    expect(await save([tip(SECOND, 'Richmond')], work.id)).toMatchObject({ ok: false });
    expect(await save([tip(SECOND, 'Richmond', 20)], work.id)).toMatchObject({ ok: true });
  });

  it('changing the choice waits for the comp before it holds the account', async () => {
    const work = await comp(true);
    let switching!: ReturnType<typeof setOwnTippingTips>;
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TippingComp" WHERE "id" = ${work.id} FOR UPDATE`;
      switching = setOwnTippingTips({ userId: ANN, compId: work.id, ownTips: false });
      switching.catch(() => undefined);
      await vi.waitFor(
        async () => {
          const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`;
          expect(waiting).toBeGreaterThan(0);
        },
        { timeout: 4_000, interval: 20 }
      );
      // As account deletion does next. NOWAIT fails here if the switch already holds the row.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${ANN} FOR UPDATE NOWAIT`;
    });
    expect(await switching).toMatchObject({ ok: true });
  });

  it('leaving and rejoining keeps started matches and starts open ones as a copy', async () => {
    const work = await comp(false);
    await joinTippingComp({
      userId: BOB,
      code: work.inviteCode,
      displayName: 'Bob',
      ownTips: true,
    });
    await save([tip(FIRST, 'Hawthorn', 5), tip(SECOND, 'Carlton')], undefined, BOB);
    await save([tip(FIRST, 'Geelong', 5), tip(SECOND, 'Richmond')], work.id, BOB);
    await playFirst();
    expect(await leaveTippingComp({ userId: BOB, compId: work.id })).toMatchObject({ ok: true });
    const back = await joinTippingComp({
      userId: BOB,
      code: work.inviteCode,
      displayName: 'Bob',
      ownTips: true,
    });
    expect(back).toMatchObject({ ok: true });
    const view = await loadTippingRound({ userId: BOB, compId: work.id });
    expect(view?.matches.map((m) => m.myTip?.pickedClub)).toEqual(['Geelong', 'Carlton']);
  });

  it('a save and a removal at the same moment both finish', async () => {
    const work = await comp(true);
    await joinTippingComp({
      userId: BOB,
      code: work.inviteCode,
      displayName: 'Bob',
      ownTips: true,
    });
    const [saved, removed] = await Promise.all([
      save([tip(FIRST, 'Geelong', 5), tip(SECOND, 'Richmond')], work.id, BOB),
      removeTippingMember({ userId: ANN, compId: work.id, memberUserId: BOB }),
    ]);
    expect(removed).toMatchObject({ ok: true });
    if (!saved.ok) expect(saved.code).toBe('not-found');
    expect(await loadTippingRound({ userId: BOB, compId: work.id })).toBeNull();
  });

  it('offers the choice only to someone in two comps, and tells nobody else', async () => {
    const work = await comp(false);
    const myTips = async (userId: string) =>
      (await loadTippingCompView({ userId, compId: work.id }))?.myTips;
    expect(await myTips(ANN)).toEqual({ own: false, offered: false, kept: [] });
    await comp(false, 'Family comp');
    expect(await myTips(ANN)).toEqual({ own: false, offered: true, kept: [] });
    await setOwnTippingTips({ userId: ANN, compId: work.id, ownTips: true });
    await joinTippingComp({ userId: BOB, code: work.inviteCode, displayName: 'Bob' });
    expect(await myTips(BOB)).toEqual({ own: false, offered: false, kept: [] });
    const seen = await loadTippingCompView({ userId: BOB, compId: work.id });
    expect(JSON.stringify(seen?.ladder)).not.toContain('ownTips');
  });

  it('carries the choice into next season and goes with a deleted account', async () => {
    const work = await comp(true);
    await save([tip(SECOND, 'Carlton')], work.id);
    await playFirst();
    await prisma.aflMatch.update({
      where: { matchUid: SECOND },
      data: { startTimeUtc: hours(-2), status: 'final' },
    });
    const renewed = await renewTippingComp({
      userId: ANN,
      compId: work.id,
      season: SEASON + 1,
    });
    if (!renewed.ok) throw new Error(renewed.message);
    expect(
      await prisma.tippingCompMember.findFirst({ where: { compId: renewed.data.id } })
    ).toMatchObject({ userId: ANN, ownTips: true });
    expect(await own()).toHaveLength(1);
    await deleteAccountForUser(ANN);
    expect(await own()).toEqual([]);
  });
});
