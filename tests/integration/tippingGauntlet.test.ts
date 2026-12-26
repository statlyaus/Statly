/**
 * The Gauntlet against the migrated PostgreSQL schema: when a pick is an entry and when it is too
 * late, changing one, two saves at once for one club, using a club again, what a rival's view gives
 * away, names, and account deletion.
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
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import { loadGauntletCard, loadGauntletView, saveGauntletPick } from '@/server/tipping/gauntlet';
import { announceGauntletResults, removeGauntletPlayer } from '@/server/tipping/gauntletResult';

const SEASON = 1906;
const P = 'gauntlet-int';
const ANN = `${P}-ann`;
const BOB = `${P}-bob`;
const NEW_USER = `${P}-new`;
const CY = `${P}-cy`;
const USERS = [ANN, BOB, NEW_USER, CY];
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

/** The AFL corrects a result: a new row takes over from the current one, as the results ETL does. */
async function correctResult(round: number, home: string, margin: number) {
  const current = await prisma.aflMatchResult.findFirstOrThrow({
    where: { matchUid: uid(round, home), supersededById: null },
  });
  const { createdAt: _createdAt, supersedeReason: _reason, ...row } = current;
  const id = `${current.id}-corrected`;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`UPDATE "AflMatchResult" SET "supersededById" = ${id},
      "supersedeReason" = 'corrected' WHERE "id" = ${current.id}`;
    await tx.aflMatchResult.create({
      data: { ...row, id, homePoints: 80 + margin, margin, contentHash: `${id}-${margin}` },
    });
  });
}

const announce = async (now: number) => {
  const { announced, failed } = await announceGauntletResults(at(now));
  expect(failed).toEqual([]);
  return announced;
};

/** A client whose pick save runs `before` after everything is judged and just before the write. */
const pausedBeforeWrite = (before: () => Promise<unknown>): Pick<PrismaClient, '$transaction'> => {
  const pausing = <T extends object>(target: T, key: string, value: (own: never) => unknown): T =>
    new Proxy(target, {
      get: (from, name) => {
        const own = Reflect.get(from, name);
        return name === key ? value(own as never) : own;
      },
    });
  return {
    $transaction: ((work: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
      prisma.$transaction((tx) =>
        work(
          pausing(
            tx,
            'tippingGauntletPick',
            (picks: Prisma.TransactionClient['tippingGauntletPick']) =>
              pausing(picks, 'upsert', () => async (args: Prisma.TippingGauntletPickUpsertArgs) => {
                await before();
                return picks.upsert(args);
              })
          )
        )
      )) as PrismaClient['$transaction'],
  };
};

const save = (
  userId: string,
  round: number,
  pickedClub: string,
  now: number,
  client: Pick<PrismaClient, '$transaction'>
) =>
  saveGauntletPick(
    { userId, season: SEASON, round, matchUid: uid(round, pickedClub), pickedClub, now: at(now) },
    client
  );
const pause = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));
/** Rounds count as started by the clock too, for a deletion, which goes by it. */
const startRounds = (last: number) =>
  prisma.aflMatch.updateMany({
    where: { season: SEASON, roundNumber: { lte: last } },
    data: { status: 'final' },
  });
const winnersFor = async (userId: string, now: number) => {
  const card = await loadGauntletCard({ userId, season: SEASON, now: at(now) });
  const page = await view(userId, now);
  expect(page.winners).toEqual(card.winners);
  expect(page.result?.winners ?? []).toEqual(card.winners);
  return card.winners.map((winner) => winner.name);
};

/** Gives an account a fantasy league, so deleting it anonymises its row instead. */
async function giveLeague(ownerId: string) {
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
      ownerId,
      settingsId: LEAGUE,
      categoriesJson: [],
      members: { create: { userId: ownerId, teamName: 'Ann FC', role: LeagueRole.OWNER } },
    },
  });
}

async function cleanup() {
  await prisma.tippingGauntletResult.deleteMany({ where: { season: SEASON } });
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
    await giveLeague(ANN);
    await prisma.tippingJokerRound.create({ data: { userId: ANN, season: SEASON, round: 2 } });
    await expect(deleteAccountForUser(ANN)).resolves.toMatchObject({ prismaOutcome: 'anonymised' });
    expect(await stored(ANN)).toEqual([]);
    expect(await prisma.tippingJokerRound.count({ where: { userId: ANN } })).toBe(0);
    expect(await view(BOB, startOf(1) - HOUR)).toMatchObject({ entrants: 1, playersTotal: 1 });
  });

  describe('an announced result', () => {
    /** Ann beats Bob in Round 1 and Cy in Round 2. */
    async function decide() {
      await prisma.user.create({
        data: { id: CY, email: `${CY}@statly.local`, passwordHash: 'x', displayName: 'Cy' },
      });
      await pick(ANN, 1, 'Carlton');
      await pick(CY, 1, 'Geelong');
      await pick(BOB, 1, 'Richmond');
      await pick(ANN, 2, 'Geelong');
      await pick(CY, 2, 'Richmond');
      await playMatch(1, 'Carlton', 10);
      await playMatch(1, 'Geelong', 5);
      await playMatch(2, 'Geelong', 20);
      await playMatch(2, 'Carlton', 30);
    }
    const after = startOf(3) - HOUR;

    it('names nobody until it is stored, then says so on the page and the card', async () => {
      await decide();
      expect(await winnersFor(BOB, after)).toEqual([]);
      expect((await view(BOB, after)).phase).toBe('deciding');
      // Reading the page stores nothing.
      expect(await prisma.tippingGauntletResult.count({ where: { season: SEASON } })).toBe(0);
      expect(await announce(after)).toEqual([SEASON]);
      expect(await winnersFor(BOB, after)).toEqual(['Ann']);
      expect(await view(BOB, after)).toMatchObject({
        phase: 'finished',
        entrants: 3,
        stillIn: 1,
        leftAfter: [
          { round: 1, left: 2 },
          { round: 2, left: 1 },
        ],
        result: { how: 'last-in', margin: 30, roundsSurvived: 2, lastOut: { name: 'Cy' } },
      });
    });

    it('takes a correction made before it, and none after it', async () => {
      await decide();
      await correctResult(2, 'Geelong', 21);
      await announce(after);
      // The match cards carry the AFL ladder, which a correction does change; a finished page has none.
      const shown = async () => ({ ...(await view(BOB, after)), matches: [] });
      const announced = await shown();
      expect(announced.result).toMatchObject({ margin: 31 });
      // Ann would have gone out in Round 1, and Bob would have stayed in.
      await correctResult(1, 'Carlton', -10);
      expect(await announce(after)).toEqual([]);
      expect(await shown()).toEqual(announced);
      await expect(pick(BOB, 3, 'Sydney', after)).resolves.toMatchObject({
        ok: false,
        code: 'finished',
      });
    });

    it.each(['deleted', 'anonymised'] as const)(
      'stays with a winner whose account is %s, without their name or id',
      async (prismaOutcome) => {
        await decide();
        await announce(after);
        if (prismaOutcome === 'anonymised') await giveLeague(ANN);
        await expect(deleteAccountForUser(ANN)).resolves.toMatchObject({ prismaOutcome });
        expect(await winnersFor(BOB, after)).toEqual(['Deleted user']);
        const page = await view(BOB, after);
        expect(page.result).toMatchObject({
          margin: 30,
          roundsSurvived: 2,
          winnerHistory: [],
          lastOut: { name: 'Cy' },
        });
        expect(page.players.map((row) => [row.rank, row.name, row.outRound])).toEqual([
          [1, 'Deleted user', null],
          [2, 'Cy', 2],
          [3, 'Bob', 1],
        ]);
        expect(await announce(after)).toEqual([]);
        const kept = await prisma.tippingGauntletResult.findUnique({
          where: { season: SEASON },
          include: { winners: true },
        });
        expect(kept?.winners).toMatchObject([{ userId: null, margin: 30 }]);
        expect(JSON.stringify(kept)).not.toMatch(/gauntlet-int|Ann/);
      }
    );

    it('is stored first when the winner deletes their account before the hourly check', async () => {
      await decide();
      // The deletion goes by the clock, so these rounds have to be over by it.
      await startRounds(2);
      await deleteAccountForUser(ANN);
      expect(await winnersFor(BOB, after)).toEqual(['Deleted user']);
    });

    it('keeps the counts, and makes nobody else the runner-up, when a player who lost is deleted', async () => {
      await decide();
      await correctResult(2, 'Geelong', -20);
      await announce(after);
      // Ann and Cy both went out in Round 2, and Ann had the higher margin.
      const before = await view(BOB, after);
      expect(before.result).toMatchObject({
        how: 'margin',
        contenders: 2,
        runnerUp: { name: 'Cy', behind: 5 },
      });
      await deleteAccountForUser(CY);
      const page = await view(BOB, after);
      expect(page).toMatchObject({ entrants: 3, leftAfter: before.leftAfter, playersTotal: 2 });
      expect(page.result).toMatchObject({ contenders: 2, runnerUp: null, margin: 10 });
      expect(await winnersFor(BOB, after)).toEqual(['Ann']);
    });

    it('keeps a shared win shared when one of the winners is deleted', async () => {
      await pick(ANN, 1, 'Carlton');
      await pick(BOB, 1, 'Carlton');
      await playMatch(1, 'Carlton', -10);
      await announce(after);
      expect(await winnersFor(BOB, after)).toEqual(['Ann', 'Bob']);
      await deleteAccountForUser(ANN);
      expect(await winnersFor(BOB, after)).toEqual(['Bob', 'Deleted user']);
      expect((await view(BOB, after)).players.map((row) => row.rank)).toEqual([1, 1]);
    });

    it('is stored once by checks that overlap each other and a deletion', async () => {
      await decide();
      const [first, second, third] = await Promise.all([
        announce(after),
        announce(after),
        announce(after),
        deleteAccountForUser(BOB),
      ]);
      expect([...first, ...second, ...third]).toEqual([SEASON]);
      expect(await prisma.tippingGauntletWinner.count({ where: { season: SEASON } })).toBe(1);
      expect(await winnersFor(CY, after)).toEqual(['Ann']);
    });

    it('never stores an account that was deleted while the check waited', async () => {
      await decide();
      let checking!: Promise<number[]>;
      await prisma.$transaction(async (tx) => {
        await removeGauntletPlayer(tx, ANN);
        await tx.user.delete({ where: { id: ANN } });
        checking = announce(after);
        await new Promise((resolve) => setTimeout(resolve, 200));
      });
      await expect(checking).resolves.toEqual([SEASON]);
      const winners = await prisma.tippingGauntletWinner.findMany({ where: { season: SEASON } });
      expect(winners.map((winner) => winner.userId)).not.toContain(ANN);
    });

    it('keeps the rounds played when a deletion leaves one player, whose win outlasts their account', async () => {
      await prisma.user.create({
        data: { id: CY, email: `${CY}@statly.local`, passwordHash: 'x', displayName: 'Cy' },
      });
      await pick(ANN, 1, 'Carlton');
      await pick(BOB, 1, 'Carlton');
      await pick(CY, 1, 'Richmond');
      await pick(ANN, 2, 'Geelong');
      await pick(BOB, 2, 'Geelong');
      await playMatch(1, 'Carlton', 10);
      await playMatch(2, 'Geelong', 5);
      await startRounds(2);
      expect(await announce(after)).toEqual([]);

      await deleteAccountForUser(BOB);
      expect(await winnersFor(CY, after)).toEqual(['Ann']);
      const page = await view(CY, after);
      expect(page).toMatchObject({
        round: 2,
        entrants: 2,
        leftAfter: [
          { round: 1, left: 1 },
          { round: 2, left: 1 },
        ],
        result: { how: 'last-in', round: 2, margin: 15, roundsSurvived: 2, lastOut: null },
      });
      expect(page.result?.winnerHistory.map((entry) => entry.club)).toEqual(['Carlton', 'Geelong']);

      await deleteAccountForUser(ANN);
      expect(await winnersFor(CY, after)).toEqual(['Deleted user']);
      expect((await view(CY, after)).result).toMatchObject({ margin: 15, roundsSurvived: 2 });
    });
  });

  describe('a pick saved at the same moment', () => {
    const early = startOf(1) - HOUR;

    it.each([
      ['a new pick', 2],
      ['a changed pick', 1],
    ] as const)('as the account is deleted: %s is gone too', async (_name, round) => {
      await pick(ANN, 1, 'Carlton');
      await giveLeague(ANN);
      let deleting!: ReturnType<typeof deleteAccountForUser>;
      const client = pausedBeforeWrite(async () => {
        deleting = deleteAccountForUser(ANN);
        deleting.catch(() => undefined);
        await pause();
      });
      await expect(save(ANN, round, 'Sydney', early, client)).resolves.toMatchObject({ ok: true });
      await expect(deleting).resolves.toMatchObject({ prismaOutcome: 'anonymised' });
      expect(await stored(ANN)).toEqual([]);
    });

    it('is refused once the account is deleted', async () => {
      await pick(ANN, 1, 'Carlton');
      await giveLeague(ANN);
      await deleteAccountForUser(ANN);
      await expect(pick(ANN, 1, 'Sydney')).resolves.toMatchObject({
        ok: false,
        code: 'account-deleted',
      });
      expect(await stored(ANN)).toEqual([]);
    });

    it('does not wait for a deletion that is passing this player a comp', async () => {
      await prisma.$transaction(async (tx) => {
        // What making them the owner holds on their row, before the deletion asks for the results lock.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${ANN} FOR KEY SHARE`;
        await expect(
          Promise.race([pick(ANN, 1, 'Carlton'), pause(1_500).then(() => 'waited')])
        ).resolves.toMatchObject({ ok: true });
      });
    });

    it('as the result is announced: the pick lands first, and none after it', async () => {
      await pick(ANN, 1, 'Carlton');
      await pick(BOB, 1, 'Richmond');
      const roundTwo = startOf(2) - HOUR;
      let checking!: Promise<number[]>;
      let announcedBeforeWrite: number | undefined;
      const client = pausedBeforeWrite(async () => {
        await playMatch(1, 'Carlton', 10);
        checking = announce(roundTwo);
        await pause();
        announcedBeforeWrite = await prisma.tippingGauntletResult.count({
          where: { season: SEASON },
        });
      });
      await expect(save(ANN, 2, 'Sydney', startOf(1, 1) - HOUR, client)).resolves.toMatchObject({
        ok: true,
      });
      expect(announcedBeforeWrite).toBe(0);
      await expect(checking).resolves.toEqual([SEASON]);
      await expect(pick(ANN, 2, 'Geelong', roundTwo)).resolves.toMatchObject({
        ok: false,
        code: 'finished',
        message: 'This season’s Gauntlet is over.',
      });
    });

    it('says the result is being checked, not that it is over, until it is announced', async () => {
      await pick(ANN, 1, 'Carlton');
      await playMatch(1, 'Carlton', 10);
      await expect(pick(ANN, 2, 'Geelong', startOf(2) - HOUR)).resolves.toMatchObject({
        ok: false,
        code: 'finished',
        message: 'The Gauntlet’s result is being checked, so picks are closed.',
      });
    });
  });
});
