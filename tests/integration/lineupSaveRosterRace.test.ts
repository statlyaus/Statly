/**
 * A lineup save racing a drop for the same team, in a round whose lineup is still open. The save
 * checks the roster, then writes its rows; a drop that commits in between must not leave the
 * dropped player in the saved lineup, because scoring reads the lineup and not the roster. Both take
 * the League row lock, so one waits for the other and the lineup never names a player off the
 * roster.
 */
import type { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
// No AFL games are known for the round: it starts in ten days.
vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatchesResult: vi.fn(async () => ({ ok: true, matches: [] })),
  getRoundMatches: vi.fn().mockResolvedValue([]),
  getRoundPlayerStatsResult: vi.fn().mockResolvedValue({ ok: true, stats: [] }),
}));
vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: vi.fn(async () => 'int-lineup-race-user'),
}));
vi.mock('@/lib/leagueMembership', () => ({
  verifyLeagueMembership: vi.fn().mockResolvedValue({ isMember: true }),
}));

import { POST } from '@/app/api/leagues/[id]/actions/[userId]/route';
import { prisma } from '@/lib/prisma';
import { saveMemberLineup } from '@/server/leagues/lineupService';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const LEAGUE = 'int-lineup-race-league';
const SETTINGS = 'int-lineup-race-settings';
const SEASON = 'int-lineup-race-season';
const USER = 'int-lineup-race-user';
const MEMBER = 'int-lineup-race-member';
const KEPT = 'int-lineup-race-kept';
const DROPPED = 'int-lineup-race-dropped';
const ROUND = 1;

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [KEPT, DROPPED],
    settingsIds: [SETTINGS],
    userIds: [USER],
  });

/** Seeds an active competition whose round 1 starts in ten days, and returns its lineup id. */
async function seed(): Promise<string> {
  await prisma.user.create({
    data: { id: USER, email: `${USER}@statly.local`, passwordHash: 'x', displayName: USER },
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 4,
      benchSize: 2,
      maxTeams: 4,
      pickSeconds: 60,
      draftType: 'SNAKE',
      competitionRulesVersion: 1,
      competitionStatus: 'ACTIVE',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Lineup race',
      inviteCode: 'INTLNRACE',
      ownerId: USER,
      settingsId: SETTINGS,
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2026 season', year: 2026 },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  await prisma.draft.create({
    data: { leagueId: LEAGUE, seasonId: SEASON, status: 'COMPLETED', totalPicks: 4 },
  });
  await prisma.leagueMember.create({
    data: { id: MEMBER, leagueId: LEAGUE, userId: USER, role: 'OWNER', teamName: 'Racers' },
  });
  await prisma.player.createMany({
    data: [
      { id: KEPT, name: 'Kept Player', club: 'Geelong', position: 'MID' },
      { id: DROPPED, name: 'Dropped Player', club: 'Geelong', position: 'MID' },
    ],
  });
  await prisma.leagueRosterPlayer.createMany({
    data: [
      { leagueId: LEAGUE, memberId: MEMBER, playerId: KEPT },
      { leagueId: LEAGUE, memberId: MEMBER, playerId: DROPPED },
    ],
  });
  const startsAt = new Date(Date.now() + 10 * 86_400_000);
  await prisma.leagueCompetitionRound.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      fixtureVersion: 1,
      round: ROUND,
      aflRound: ROUND,
      status: 'SCHEDULED',
      startsAt,
      endsAt: new Date(startsAt.getTime() + 3 * 86_400_000),
    },
  });
  const lineup = await prisma.leagueLineup.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      memberId: MEMBER,
      round: ROUND,
      players: { create: [{ playerId: KEPT, slot: 'MID', slotIndex: 0 }] },
    },
  });
  return lineup.id;
}

function dropPlayer(playerId: string): Promise<Response> {
  return POST(
    new Request(`https://statly.test/api/leagues/${LEAGUE}/actions/${USER}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actionType: 'DROP_PLAYER', details: { playerId } }),
    }) as NextRequest,
    { params: Promise.resolve({ id: LEAGUE, userId: USER }) }
  ) as Promise<Response>;
}

async function lockWaiters(): Promise<number> {
  const [row] = await prisma.$queryRaw<{ waiting: bigint }[]>`
    SELECT count(*) AS waiting FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return Number(row?.waiting ?? 0);
}

/** Polls until `done` holds, for at most fifteen seconds. */
async function until(done: () => Promise<boolean> | boolean, what: string) {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (await done()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`timed out waiting for ${what}`);
}

let lineupId = '';

beforeEach(async () => {
  await removeFixture();
  lineupId = await seed();
});

afterAll(removeFixture);

describe('a lineup save racing a drop in an open round', () => {
  it('never commits a lineup that names a player the drop took off the roster', async () => {
    let releaseBlocker!: () => void;
    const blockerMayCommit = new Promise<void>((resolve) => {
      releaseBlocker = resolve;
    });
    let blockerHoldsLock!: () => void;
    const blockerLocked = new Promise<void>((resolve) => {
      blockerHoldsLock = resolve;
    });

    // Holds the lineup row, so the save stalls just before it writes its rows: after it has read
    // the roster with both players on it.
    const blocker = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "LeagueLineup" WHERE id = ${lineupId} FOR UPDATE`;
        blockerHoldsLock();
        await blockerMayCommit;
      },
      { timeout: 20_000 }
    );
    await blockerLocked;

    const save = saveMemberLineup({
      leagueId: LEAGUE,
      memberId: MEMBER,
      round: ROUND,
      players: [
        { playerId: KEPT, slot: 'MID', slotIndex: 0 },
        { playerId: DROPPED, slot: 'MID', slotIndex: 1 },
      ],
    });
    await until(async () => (await lockWaiters()) >= 1, 'the save to wait on a lock');

    // The drop runs while the save is in flight. Without a shared lock it commits at once; with
    // one it queues behind the save.
    let dropSettled = false;
    const drop = dropPlayer(DROPPED).finally(() => {
      dropSettled = true;
    });
    await until(
      async () => dropSettled || (await lockWaiters()) >= 2,
      'the drop to finish or wait'
    );

    releaseBlocker();
    await blocker;
    const [saved, dropped] = await Promise.all([save, drop]);

    expect(dropped.status).toBe(200);
    const roster = await prisma.leagueRosterPlayer.findMany({
      where: { leagueId: LEAGUE, memberId: MEMBER },
      select: { playerId: true },
    });
    expect(roster.map((row) => row.playerId)).toEqual([KEPT]);

    const lineupPlayers = await prisma.leagueLineupPlayer.findMany({
      where: { lineup: { leagueId: LEAGUE, seasonId: SEASON, memberId: MEMBER, round: ROUND } },
      select: { playerId: true },
    });
    expect(lineupPlayers.map((row) => row.playerId)).toEqual([KEPT]);
    // The save reports what it stored: both players, before the drop took one out.
    expect(saved.ok).toBe(true);
  });
});

describe('two devices saving over the same lineup', () => {
  const stored = async () =>
    (
      await prisma.leagueLineupPlayer.findMany({
        where: { lineupId },
        select: { playerId: true, slot: true, slotIndex: true },
        orderBy: { slotIndex: 'asc' },
      })
    ).map(({ playerId, slot, slotIndex }) => ({ playerId, slot, slotIndex }));
  const save = (slotIndex: number, base?: unknown) =>
    saveMemberLineup({
      leagueId: LEAGUE,
      memberId: MEMBER,
      round: ROUND,
      players: [{ playerId: KEPT, slot: 'MID', slotIndex }],
      base,
    });

  it('stores one and refuses the other until it has seen the first', async () => {
    const opened = await stored();
    const results = await Promise.all([save(1, opened), save(2, opened)]);

    const refused = results.findIndex((result) => !result.ok);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results[refused]).toMatchObject({ code: 'LINEUP_CHANGED' });
    const kept = await stored();
    expect(kept).toEqual([{ playerId: KEPT, slot: 'MID', slotIndex: refused === 0 ? 2 : 1 }]);

    // Sending the stored lineup again, as after a lost answer, is not a clash.
    await expect(save(kept[0].slotIndex, opened)).resolves.toMatchObject({ ok: true });
    await expect(save(3, kept)).resolves.toMatchObject({ ok: true });
    // An older app that does not say what it opened still saves.
    await expect(save(0)).resolves.toMatchObject({ ok: true });
  });
});
