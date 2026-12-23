/**
 * The Gauntlet against the migrated PostgreSQL schema: when a pick is an entry and when it is too
 * late, changing one, two saves at once for one club, using a club again, what a rival's view gives
 * away, names, and account deletion.
 */
import { DraftType, LeagueRole, PickOrder, WaiverRule } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { deleteUser: vi.fn() },
  firebaseAdminIsDisabled: () => true,
}));

import { prisma } from '@/lib/prisma';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import { loadGauntletView, saveGauntletPick } from '@/server/tipping/gauntlet';

const SEASON = 1906;
const P = 'gauntlet-int';
const ANN = `${P}-ann`;
const BOB = `${P}-bob`;
const NEW_USER = `${P}-new`;
const USERS = [ANN, BOB, NEW_USER];
const LEAGUE = `${P}-league`;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PAIRS = [
  ['Geelong', 'GEE', 'Hawthorn', 'HAW'],
  ['Carlton', 'CAR', 'Richmond', 'RIC'],
  ['Sydney', 'SYD', 'Collingwood', 'COL'],
] as const;
/** Four rounds a week apart from tomorrow, three matches three hours apart. */
const base = Date.now() + DAY;
const startOf = (round: number, match = 0) => base + (round - 1) * 7 * DAY + match * 3 * HOUR;
const at = (time: number) => new Date(time);
const uid = (round: number, club: string) => {
  const [, home, , away] = PAIRS.find(([h, , a]) => h === club || a === club)!;
  return `${SEASON}-R${round}-${home}-${away}`;
};

const pick = (userId: string, round: number, pickedClub: string, now?: number) =>
  saveGauntletPick({
    userId,
    season: SEASON,
    round,
    matchUid: uid(round, pickedClub),
    pickedClub,
    now: now === undefined ? at(startOf(1) - HOUR) : at(now),
  });
const view = (userId: string, now: number) =>
  loadGauntletView({ userId, season: SEASON, now: at(now) });
const stored = async (userId: string) =>
  (await prisma.tippingGauntletPick.findMany({ where: { userId }, orderBy: { round: 'asc' } })).map(
    (row) => [row.round, row.pickedClub]
  );

/** The home club wins by `margin`, or the match is abandoned. */
async function playMatch(round: number, home: string, margin: number | 'abandoned') {
  const [homeClub, , awayClub] = PAIRS.find(([club]) => club === home)!;
  const played = margin !== 'abandoned';
  await prisma.aflMatchResult.create({
    data: {
      season: SEASON,
      round,
      matchId: `${SEASON}${round}${home}`,
      matchUid: uid(round, home),
      homeClub,
      awayClub,
      homePoints: played ? 80 + margin : null,
      awayPoints: played ? 80 : null,
      margin: played ? margin : null,
      status: played ? 'FINAL' : 'ABANDONED',
      fetchedAt: new Date(),
      contentHash: `${uid(round, home)}-${margin}`,
    },
  });
}

async function cleanup() {
  await prisma.leagueMember.deleteMany({ where: { leagueId: LEAGUE } });
  await prisma.league.deleteMany({ where: { id: LEAGUE } });
  await prisma.leagueSettings.deleteMany({ where: { id: LEAGUE } });
  await prisma.tippingGauntletPick.deleteMany({ where: { season: SEASON } });
  await prisma.$executeRaw`DELETE FROM "AflMatchResult" WHERE "season" = ${SEASON}`;
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.user.deleteMany({ where: { id: { in: USERS } } });
}

describe('the Gauntlet', () => {
  beforeEach(async () => {
    await cleanup();
    await prisma.aflMatch.createMany({
      data: [1, 2, 3, 4].flatMap((round) =>
        PAIRS.map(([homeTeam, , awayTeam], index) => ({
          matchUid: uid(round, homeTeam),
          season: SEASON,
          roundNumber: round,
          homeTeam,
          awayTeam,
          venue: 'M.C.G.',
          startTimeUtc: at(startOf(round, index)),
          status: 'scheduled' as const,
          confirmedByeTeamsJson: [],
        }))
      ),
    });
    await prisma.user.createMany({
      data: [ANN, BOB].map((id) => ({
        id,
        email: `${id}@statly.local`,
        passwordHash: 'x',
        displayName: id === ANN ? 'Ann' : 'Bob',
      })),
    });
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('takes an entry until the first Round 1 match starts', async () => {
    await expect(pick(ANN, 1, 'Sydney', startOf(1) - 1)).resolves.toEqual({
      ok: true,
      data: { matchUid: uid(1, 'Sydney'), pickedClub: 'Sydney', round: 1 },
    });
    // Sydney's match is still to start, but entries have closed.
    await expect(pick(BOB, 1, 'Sydney', startOf(1))).resolves.toMatchObject({
      ok: false,
      code: 'entries-closed',
    });
    expect((await view(BOB, startOf(1))).phase).toBe('closed');
    expect(await stored(BOB)).toEqual([]);
  });

  it('needs the Round 1 pick before one made ahead', async () => {
    await expect(pick(ANN, 2, 'Sydney')).resolves.toMatchObject({ ok: false, code: 'enter-first' });
    await pick(ANN, 1, 'Carlton');
    await expect(pick(ANN, 2, 'Sydney')).resolves.toMatchObject({ ok: true });
  });

  it('lets an entrant change until their own match starts', async () => {
    await pick(ANN, 1, 'Carlton');
    const roundOne = startOf(1) + HOUR;
    await expect(pick(ANN, 1, 'Geelong', roundOne)).resolves.toMatchObject({
      ok: false,
      code: 'match-locked',
    });
    await expect(pick(ANN, 1, 'Sydney', roundOne)).resolves.toMatchObject({ ok: true });
    expect(await stored(ANN)).toEqual([[1, 'Sydney']]);
    await pick(ANN, 1, 'Carlton', roundOne);
    await expect(pick(ANN, 1, 'Sydney', startOf(1, 1))).resolves.toMatchObject({
      ok: false,
      code: 'pick-locked',
    });
    expect(await stored(ANN)).toEqual([[1, 'Carlton']]);
  });

  it('finds a stored pick by its club, as the page does', async () => {
    await pick(ANN, 1, 'Carlton');
    await prisma.aflMatch.create({
      data: {
        matchUid: `${SEASON}-R1-RIC-CAR`,
        season: SEASON,
        roundNumber: 1,
        homeTeam: 'Richmond',
        awayTeam: 'Carlton',
        venue: 'M.C.G.',
        startTimeUtc: at(startOf(1, 1)),
        status: 'scheduled',
        confirmedByeTeamsJson: [],
        lastUpdatedAt: at(Date.now() + HOUR),
      },
    });
    const afterStart = startOf(1, 1) + 1;
    expect((await view(ANN, afterStart)).pick).toMatchObject({
      club: 'Carlton',
      outcome: 'pending',
    });
    await expect(pick(ANN, 1, 'Sydney', afterStart)).resolves.toMatchObject({
      ok: false,
      code: 'pick-locked',
    });

    // Moved to another round: nothing holds the pick, so a new one is taken.
    await prisma.aflMatch.updateMany({
      where: { season: SEASON, roundNumber: 1, homeTeam: { in: ['Carlton', 'Richmond'] } },
      data: { roundNumber: 3 },
    });
    expect((await view(ANN, afterStart)).pick).toMatchObject({
      club: 'Carlton',
      startTimeUtc: null,
      outcome: 'moved',
    });
    await expect(pick(ANN, 1, 'Sydney', afterStart)).resolves.toMatchObject({ ok: true });
  });

  it('keeps exactly one of two saves at once for the same club', async () => {
    await pick(ANN, 1, 'Carlton');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await prisma.tippingGauntletPick.deleteMany({ where: { userId: ANN, round: { gt: 1 } } });
      const saves = await Promise.all([pick(ANN, 2, 'Sydney'), pick(ANN, 3, 'Sydney')]);
      expect(saves.map((save) => (save.ok ? 'saved' : save.code)).sort()).toEqual([
        'club-already-used',
        'saved',
      ]);
      expect((await stored(ANN)).filter(([, club]) => club === 'Sydney')).toHaveLength(1);
    }
  });

  it('judges a save that had to wait by the time it got through', async () => {
    const start = Date.now() + 1_500;
    await prisma.aflMatch.update({
      where: { matchUid: uid(1, 'Geelong') },
      data: { startTimeUtc: at(start) },
    });
    let saving: ReturnType<typeof saveGauntletPick> | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${ANN} FOR UPDATE`;
      saving = saveGauntletPick({
        userId: ANN,
        season: SEASON,
        round: 1,
        matchUid: uid(1, 'Sydney'),
        pickedClub: 'Sydney',
      });
      await new Promise((resolve) => setTimeout(resolve, start - Date.now() + 200));
    });
    await expect(saving).resolves.toMatchObject({ ok: false, code: 'entries-closed' });
    expect(await stored(ANN)).toEqual([]);
  });

  it('refuses a used club, and hands it back when its match is abandoned', async () => {
    await pick(ANN, 1, 'Carlton');
    await pick(BOB, 1, 'Geelong');
    await playMatch(1, 'Geelong', 10);
    const roundTwo = startOf(2) - HOUR;
    await expect(pick(ANN, 2, 'Carlton', roundTwo)).resolves.toMatchObject({
      ok: false,
      code: 'club-already-used',
    });
    await playMatch(1, 'Carlton', 'abandoned');
    await expect(pick(ANN, 2, 'Carlton', roundTwo)).resolves.toMatchObject({ ok: true });
    expect(await stored(ANN)).toEqual([
      [1, 'Carlton'],
      [2, 'Carlton'],
    ]);
  });

  it('refuses a player who is out, a finished Gauntlet and a match that was called off', async () => {
    await pick(ANN, 1, 'Carlton');
    await pick(BOB, 1, 'Richmond');
    await playMatch(1, 'Sydney', 'abandoned');
    await expect(pick(ANN, 1, 'Sydney')).resolves.toMatchObject({
      ok: false,
      code: 'match-locked',
    });
    await prisma.user.create({
      data: {
        id: NEW_USER,
        email: `${NEW_USER}@statly.local`,
        passwordHash: 'x',
        displayName: 'Cy',
      },
    });
    await pick(NEW_USER, 1, 'Carlton');
    await playMatch(1, 'Carlton', 10);
    const roundTwo = startOf(2) - HOUR;
    await expect(pick(BOB, 2, 'Geelong', roundTwo)).resolves.toMatchObject({
      ok: false,
      code: 'eliminated',
    });
    await pick(ANN, 2, 'Geelong', roundTwo);
    await pick(NEW_USER, 2, 'Hawthorn', roundTwo);
    await playMatch(2, 'Geelong', 10);
    await expect(pick(ANN, 3, 'Sydney', startOf(3) - HOUR)).resolves.toMatchObject({
      ok: false,
      code: 'finished',
    });
  });

  it('refuses a round that does not count and a club not in the match', async () => {
    await expect(pick(ANN, 9, 'Sydney')).resolves.toMatchObject({
      ok: false,
      code: 'invalid-input',
    });
    await expect(
      saveGauntletPick({
        userId: ANN,
        season: SEASON,
        round: 1,
        matchUid: uid(1, 'Sydney'),
        pickedClub: 'Geelong',
      })
    ).resolves.toMatchObject({ ok: false, code: 'invalid-input' });
  });

  it('gives a rival nothing about a pick before its match starts, and no user ids', async () => {
    await pick(ANN, 1, 'Sydney');
    await pick(BOB, 1, 'Carlton');
    // The second and third matches are still to start, so Ann can move between them.
    const early = startOf(1) + HOUR;
    const unseen = JSON.stringify(await view(BOB, early));
    await pick(ANN, 1, 'Richmond', early);
    expect(JSON.stringify(await view(BOB, early))).toBe(unseen);
    await pick(ANN, 1, 'Sydney', early);
    const now = startOf(1, 1) + HOUR;
    const before = JSON.stringify(await view(BOB, now));
    await pick(ANN, 1, 'Collingwood', now);
    expect(JSON.stringify(await view(BOB, now))).toBe(before);
    expect(before).not.toContain(P);
    const seen = await view(BOB, now);
    expect(seen.players.map((row) => [row.name, row.pick])).toEqual([
      ['Ann', 'hidden'],
      ['Bob', { club: 'Carlton', opponent: 'Richmond', outcome: 'pending', margin: null }],
    ]);
    const started = await view(BOB, startOf(1, 2));
    expect(started.players[0].pick).toMatchObject({ club: 'Collingwood', outcome: 'pending' });
  });

  it('needs a name of the player’s own, and makes no account for one without', async () => {
    await expect(pick(NEW_USER, 1, 'Sydney')).resolves.toMatchObject({
      ok: false,
      code: 'name-required',
    });
    expect(await prisma.user.count({ where: { id: NEW_USER } })).toBe(0);
    await prisma.user.create({
      data: {
        id: NEW_USER,
        email: `${NEW_USER}@statly.local`,
        passwordHash: 'x',
        displayName: 'Tipster',
      },
    });
    await expect(pick(NEW_USER, 1, 'Sydney')).resolves.toMatchObject({
      ok: false,
      code: 'name-required',
    });
    expect((await view(NEW_USER, startOf(1) - HOUR)).needsName).toBe(true);
    expect(await stored(NEW_USER)).toEqual([]);
    await prisma.user.update({ where: { id: NEW_USER }, data: { displayName: 'Cy' } });
    await expect(pick(NEW_USER, 1, 'Sydney')).resolves.toMatchObject({ ok: true });
  });

  it('takes an account out of the pool when it is deleted but kept for its leagues', async () => {
    await pick(ANN, 1, 'Sydney');
    await pick(BOB, 1, 'Carlton');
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
        name: 'Gauntlet league',
        inviteCode: 'INTGAUN1',
        ownerId: ANN,
        settingsId: LEAGUE,
        categoriesJson: [],
        members: { create: { userId: ANN, teamName: 'Ann FC', role: LeagueRole.OWNER } },
      },
    });
    await expect(deleteAccountForUser(ANN)).resolves.toMatchObject({ prismaOutcome: 'anonymised' });
    expect(await stored(ANN)).toEqual([]);
    expect(await view(BOB, startOf(1) - HOUR)).toMatchObject({ entrants: 1, playersTotal: 1 });
  });
});
