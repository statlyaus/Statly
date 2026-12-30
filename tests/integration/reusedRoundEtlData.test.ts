/**
 * An AFL round's stats are kept between requests only while the database still holds the same rows.
 * Each write below is one the ETL, a reviewed operation or an identity repair makes; several leave
 * every timestamp alone, so a check on update times would keep serving the old round.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/etl/etlRoundData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/server/etl/etlRoundData')>();
  return {
    ...actual,
    getRoundPlayerStatsResult: vi.fn(actual.getRoundPlayerStatsResult),
    getRoundMatchesResult: vi.fn(actual.getRoundMatchesResult),
  };
});

import { prisma } from '@/lib/prisma';
import { getRoundPlayerStatsResult } from '@/server/etl/etlRoundData';
import { loadReusedRoundEtlData, MAX_REUSED_ROUNDS } from '@/server/leagues/reusedRoundEtlData';

const P = 'int-reused-round';
// A season no other test uses: these rows are global AFL data.
const SEASON = 1971;
const ROUND = 5;
const WRITTEN = new Date('1971-05-01T10:00:00.000Z');
const matchUid = (round: number) => `${P}-r${round}`;
const reads = vi.mocked(getRoundPlayerStatsResult);

async function removeFixture() {
  await prisma.aflMatchResult.deleteMany({ where: { season: SEASON } });
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.player.deleteMany({ where: { id: { startsWith: P } } });
}

const statRow = (player: string, goals: number, round = ROUND) => ({
  id: `${P}-${player}-${round}`,
  matchUid: matchUid(round),
  footywirePlayerUid: `${P}-ply-${player}`,
  season: SEASON,
  roundNumber: round,
  team: 'Geelong',
  teamAbbr: 'GEE',
  opposition: 'Sydney',
  oppositionAbbr: 'SYD',
  playerName: player,
  statsJson: { goals },
  sourceChecksum: 'x',
  lastUpdatedAt: WRITTEN,
});

const link = (player: string, playerId: string) => ({
  id: `${P}-link-${player}`,
  provider: 'footywire',
  externalId: `${P}-ply-${player}`,
  playerId: `${P}-${playerId}`,
  verifiedAt: WRITTEN,
  updatedAt: WRITTEN,
});

async function load(round = ROUND) {
  const { statsResult, matchesResult, playerIdByEtlId } = await loadReusedRoundEtlData(
    SEASON,
    round
  );
  if (!statsResult.ok || !matchesResult.ok) throw new Error('round could not be read');
  return {
    goals: Object.fromEntries(
      statsResult.stats.map((row) => [
        row.player_uid.slice(`${P}-ply-`.length),
        (row.stats as Record<string, unknown>).goals,
      ])
    ),
    statuses: matchesResult.matches.map((match) => match.status),
    links: Object.fromEntries(
      [...playerIdByEtlId].map(([etlId, id]) => [
        etlId.slice(`${P}-ply-`.length),
        id.slice(P.length + 1),
      ])
    ),
  };
}

const SEEDED = {
  goals: { ann: 1, bea: 2 },
  statuses: ['in_progress'],
  links: { ann: 'one' },
};

describe('loadReusedRoundEtlData', () => {
  beforeEach(async () => {
    await removeFixture();
    await prisma.player.createMany({
      data: ['one', 'two'].map((id) => ({
        id: `${P}-${id}`,
        name: `${P} ${id}`,
        club: 'Geelong',
        position: 'MID',
      })),
    });
    await prisma.aflMatch.create({
      data: {
        matchUid: matchUid(ROUND),
        season: SEASON,
        roundNumber: ROUND,
        homeTeam: 'Geelong',
        awayTeam: 'Sydney',
        venue: 'MCG',
        startTimeUtc: WRITTEN,
        status: 'in_progress',
        confirmedByeTeamsJson: [],
        lastUpdatedAt: WRITTEN,
      },
    });
    await prisma.playerMatchStat.createMany({ data: [statRow('ann', 1), statRow('bea', 2)] });
    await prisma.playerExternalIdentity.create({ data: link('ann', 'one') });
    expect(await load()).toEqual(SEEDED);
    reads.mockClear();
  });
  afterAll(removeFixture);

  it('reads an unchanged round once, however many requests ask for it', async () => {
    expect(await load()).toEqual(SEEDED);
    expect(await load()).toEqual(SEEDED);
    expect(reads).not.toHaveBeenCalled();
  });

  it('shares one read between requests that arrive together', async () => {
    await prisma.playerMatchStat.create({ data: statRow('cat', 3) });

    const rounds = await Promise.all([load(), load(), load(), load()]);

    expect(rounds.map(({ goals }) => goals.cat)).toEqual([3, 3, 3, 3]);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => Promise<unknown>, Partial<typeof SEEDED>]>([
    [
      'a corrected stat whose update time did not move',
      () => prisma.$executeRaw`
        UPDATE "PlayerMatchStat" SET "statsJson" = '{"goals": 7}' WHERE "id" = ${`${P}-ann-5`}`,
      { goals: { ann: 7, bea: 2 } },
    ],
    [
      'a deleted stat row',
      () => prisma.playerMatchStat.delete({ where: { id: `${P}-bea-5` } }),
      { goals: { ann: 1 } as never },
    ],
    [
      'one row swapped for another, so the count is the same',
      () =>
        prisma.$transaction([
          prisma.playerMatchStat.delete({ where: { id: `${P}-bea-5` } }),
          prisma.playerMatchStat.create({ data: statRow('cat', 2) }),
        ]),
      { goals: { ann: 1, cat: 2 } as never },
    ],
    [
      'a new link',
      () => prisma.playerExternalIdentity.create({ data: link('bea', 'two') }),
      { links: { ann: 'one', bea: 'two' } as never },
    ],
    [
      'a link moved to another player with its times unchanged',
      () => prisma.$executeRaw`
        UPDATE "PlayerExternalIdentity" SET "playerId" = ${`${P}-two`}
         WHERE "id" = ${`${P}-link-ann`}`,
      { links: { ann: 'two' } },
    ],
    [
      'a link that is no longer reviewed',
      () =>
        prisma.playerExternalIdentity.update({
          where: { id: `${P}-link-ann` },
          data: { verifiedAt: null },
        }),
      { links: {} as never },
    ],
    [
      'a deleted link',
      () => prisma.playerExternalIdentity.delete({ where: { id: `${P}-link-ann` } }),
      { links: {} as never },
    ],
    [
      'a match that finished',
      () =>
        prisma.aflMatch.update({
          where: { matchUid: matchUid(ROUND) },
          data: { status: 'final', lastUpdatedAt: WRITTEN },
        }),
      { statuses: ['final'] },
    ],
    [
      'a match moved to another round',
      () =>
        prisma.aflMatch.update({ where: { matchUid: matchUid(ROUND) }, data: { roundNumber: 6 } }),
      { statuses: [] },
    ],
  ])('reads the round again after %s', async (_name, write, change) => {
    await write();

    expect(await load()).toEqual({ ...SEEDED, ...change });
    expect(await load()).toEqual({ ...SEEDED, ...change });
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('follows a match being recorded as abandoned, then that record being superseded', async () => {
    const result = (id: string) => ({
      id: `${P}-${id}`,
      season: SEASON,
      round: ROUND,
      matchId: `${P}-mid`,
      matchUid: '1971-R5-GEE-SYD',
      homeClub: 'Geelong',
      awayClub: 'Sydney',
      fetchedAt: WRITTEN,
      contentHash: id,
    });
    await prisma.$executeRaw`
      UPDATE "AflMatch" SET "matchUid" = '1971-R5-GEE-SYD' WHERE "matchUid" = ${matchUid(ROUND)}`;
    await prisma.aflMatchResult.create({ data: { ...result('first'), status: 'ABANDONED' } });
    expect((await load()).statuses).toEqual(['final']);

    await prisma.$transaction([
      prisma.$executeRaw`SET CONSTRAINTS ALL DEFERRED`,
      prisma.$executeRaw`
        UPDATE "AflMatchResult" SET "supersededById" = ${`${P}-second`}, "supersedeReason" = 'played'
         WHERE "id" = ${`${P}-first`}`,
      prisma.aflMatchResult.create({
        data: { ...result('second'), status: 'FINAL', homePoints: 80, awayPoints: 70, margin: 10 },
      }),
    ]);
    expect((await load()).statuses).toEqual(['in_progress']);
  });

  it('does not keep a row that arrived during the read and was then deleted', async () => {
    await prisma.playerMatchStat.update({
      where: { id: `${P}-ann-5` },
      data: { statsJson: { goals: 4 } },
    });
    // The first row read waits for the write, which lands after the version was read.
    const { getRoundPlayerStatsResult: readStats } = await vi.importActual<
      typeof import('@/server/etl/etlRoundData')
    >('@/server/etl/etlRoundData');
    reads.mockImplementationOnce(async (...args) => {
      await prisma.playerMatchStat.create({ data: statRow('cat', 3) });
      return readStats(...args);
    });

    expect((await load()).goals).toEqual({ ann: 4, bea: 2 });
    await prisma.playerMatchStat.delete({ where: { id: `${P}-cat-5` } });
    expect((await load()).goals).toEqual({ ann: 4, bea: 2 });
  });

  it('does not keep a failed read', async () => {
    await prisma.playerMatchStat.create({ data: statRow('cat', 3) });
    reads.mockResolvedValueOnce({ ok: false, error: new Error('no connection') });

    await expect(load()).rejects.toThrow('round could not be read');
    expect((await load()).goals).toMatchObject({ cat: 3 });
  });

  it('keeps only the rounds used last', async () => {
    const others = Array.from({ length: MAX_REUSED_ROUNDS }, (_, index) => ROUND + 1 + index);
    await prisma.aflMatch.createMany({
      data: others.map((round) => ({
        matchUid: matchUid(round),
        season: SEASON,
        roundNumber: round,
        homeTeam: 'Geelong',
        awayTeam: 'Sydney',
        venue: 'MCG',
        startTimeUtc: WRITTEN,
        status: 'scheduled' as const,
        confirmedByeTeamsJson: [],
      })),
    });
    for (const round of others) await load(round);
    reads.mockClear();

    for (const round of others) await load(round);
    expect(reads).not.toHaveBeenCalled();
    await load(ROUND);
    expect(reads).toHaveBeenCalledTimes(1);
  });
});
