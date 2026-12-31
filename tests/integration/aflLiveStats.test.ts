/** `etl/liveStatsStore.ts` against the migrated schema. */
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import { applyAflIdentityLinks } from '@/server/players/aflIdentity';

import type { PlayerLine } from '../../etl/liveStats';
import { pgLiveStatsStore } from '../../etl/liveStatsStore';

// A season no other test uses: these rows are global AFL data.
const SEASON = 2092;
const START = new Date('2092-03-17T08:30:00Z');
const HOUR = 3_600_000;
const uid = `${SEASON}-R1-SYD-GEE`;
const later = (ms: number) => new Date(START.getTime() + ms);
const pool = new Pool({ connectionString: process.env.DATABASE_URL_TEST, max: 1 });
const store = pgLiveStatsStore(pool);

const PLAYERS = ['int-afl-link-1', 'int-afl-link-2'];

const clear = async () => {
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.player.deleteMany({ where: { id: { in: PLAYERS } } });
};

const row = (goals: number, checkedAt: Date) => ({
  matchUid: uid,
  checkedAt,
  players: [
    {
      aflPlayerId: 'CD_I1',
      name: "Test O'Player",
      team: 'Sydney',
      teamAbbr: 'SYD',
      stats: { goals, minutes: null },
    } as unknown as PlayerLine,
  ],
});
const stored = () => prisma.aflLiveStats.findUnique({ where: { matchUid: uid } });

beforeEach(async () => {
  await clear();
  await prisma.aflMatch.create({
    data: {
      matchUid: uid,
      season: SEASON,
      roundNumber: 1,
      homeTeam: 'Sydney',
      awayTeam: 'Geelong',
      venue: 'S.C.G.',
      startTimeUtc: START,
      status: 'in_progress',
      confirmedByeTeamsJson: [],
    },
  });
});

afterAll(async () => {
  await clear();
  await pool.end();
  await prisma.$disconnect();
});

describe('AFL live stats', () => {
  it('replaces a match whole with each newer reading, and never with an older one', async () => {
    await store.write([row(1, later(HOUR))]);
    await store.write([row(2, later(HOUR + 60_000))]);
    await store.write([row(1, later(HOUR))]);

    expect(await stored()).toEqual({
      matchUid: uid,
      playersJson: row(2, START).players,
      checkedAt: later(HOUR + 60_000),
    });
  });

  it('asks about a match from its start until Footywire has its stats', async () => {
    const wanted = () => store.readMatches(START.getTime() - HOUR, START.getTime());
    expect(await wanted()).toEqual([
      { matchUid: uid, homeTeam: 'Sydney', awayTeam: 'Geelong', startMs: START.getTime() },
    ]);
    expect(await store.readMatches(START.getTime() - HOUR, START.getTime() - 1)).toEqual([]);

    await prisma.playerMatchStat.create({
      data: {
        matchUid: uid,
        footywirePlayerUid: 'ply_test_player',
        season: SEASON,
        roundNumber: 1,
        team: 'Sydney',
        teamAbbr: 'SYD',
        opposition: 'Geelong',
        oppositionAbbr: 'GEE',
        playerName: 'Test Player',
        statsJson: {},
        sourceChecksum: 'x',
      },
    });
    expect(await wanted()).toEqual([]);
  });
});

describe('applyAflIdentityLinks', () => {
  const link = (index: number, playerId = PLAYERS[index]) => ({
    externalId: `int-afl-${index}`,
    playerId,
  });
  const links = () =>
    prisma.playerExternalIdentity.findMany({
      where: { playerId: { in: PLAYERS } },
      select: { provider: true, externalId: true, playerId: true, verifiedAt: true },
    });

  it('writes a reviewed file whole, or nothing when any of it is already linked', async () => {
    await prisma.player.createMany({
      data: PLAYERS.map((id) => ({ id, name: id, club: 'Sydney', position: 'MID' })),
    });
    await applyAflIdentityLinks(prisma, { create: [link(0)] }, START);
    const saved = [{ provider: 'afl', ...link(0), verifiedAt: START }];
    expect(await links()).toEqual(saved);

    for (const create of [
      [link(0), link(1)],
      [link(1), link(2, PLAYERS[0])],
    ]) {
      await expect(applyAflIdentityLinks(prisma, { create }, START)).rejects.toThrow(/linked/);
    }
    await expect(
      applyAflIdentityLinks(prisma, { create: [link(1), link(1)] }, START)
    ).rejects.toThrow(/twice/);
    expect(await links()).toEqual(saved);
  });
});
