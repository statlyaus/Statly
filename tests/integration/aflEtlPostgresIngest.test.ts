/**
 * PostgreSQL integration tests for Milestone 2.2:
 * - `etl/fixtureStore.ts` (`AflMatch` ingest, idempotency, live window & recent-start queries)
 * - `etl/statsStore.ts` + `etl/processFootywireData.ts` (`PlayerMatchStat` ingest, verified
 *   `PlayerExternalIdentity` FK linking, checksum idempotency, scheduled-match skipping, fail-closed
 *   rollback)
 * - `etl/validateMatchData.ts` (score & disposals validation against PostgreSQL tables)
 *
 * Footywire and Firestore are never contacted.
 */
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';

import {
  ingestFixtureRows,
  type FixtureSourceRow,
  UNLISTED_DATA_SOURCE,
} from '../../etl/fixtureIngest';
import { pgFixtureStore } from '../../etl/fixtureStore';
import type { PlayerRow } from '../../etl/normalizePlayerRow';
import { ingestPlayerStatRows } from '../../etl/processFootywireData';
import {
  ingestResultRows,
  recordAbandonedResult,
  type ResultSourceRow,
} from '../../etl/resultIngest';
import { pgResultStore } from '../../etl/resultStore';
import { pgStatsStore } from '../../etl/statsStore';
import { validateMatch } from '../../etl/validateMatchData';

const SEASON = 1902;
const LINKED_PLAYER_ID = 'int-etl-pg-linked-player';
const UNVERIFIED_PLAYER_ID = 'int-etl-pg-unverified-player';

const pool = new Pool({ connectionString: process.env.DATABASE_URL_TEST, max: 2 });
const fixtureStore = pgFixtureStore(pool);
const statsStore = pgStatsStore(pool);

const FIXTURE_ROWS: FixtureSourceRow[] = [
  {
    season: SEASON,
    season_game: 1,
    round_label: 'Round 1',
    home_team: 'Carlton',
    away_team: 'Collingwood',
    venue: 'M.C.G.',
    local_start: '1902-03-20 19:30:00',
    completed_match_count: 1,
  },
  {
    season: SEASON,
    season_game: 2,
    round_label: 'Round 1',
    home_team: 'Geelong',
    away_team: 'Hawthorn',
    venue: 'M.C.G.',
    local_start: '1902-03-25 19:30:00',
    completed_match_count: 1,
  },
];

function sampleStatRow(overrides: Partial<PlayerRow> = {}): PlayerRow {
  return {
    season: SEASON,
    round: 1,
    team: 'Carlton',
    opposition: 'Collingwood',
    player_name: 'Patrick Cripps',
    kicks: 15,
    handballs: 15,
    disposals: 30,
    marks: 5,
    tackles: 7,
    goals: 2,
    behinds: 1,
    hit_outs: 0,
    clearances: 9,
    inside_50s: 6,
    rebound_50s: 2,
    clangers: 3,
    contested_possessions: 18,
    uncontested_possessions: 12,
    frees_for: 2,
    frees_against: 1,
    one_percenters: 1,
    goal_assists: 1,
    turnovers: 3,
    intercepts: 2,
    metres_gained: 420,
    contested_marks: 1,
    effective_disposals: 24,
    disposal_efficiency: 80,
    score_involvements: 8,
    minutes: 96,
    tog_pct: 84.5,
    ...overrides,
  };
}

async function cleanup() {
  await prisma.playerMatchStat.deleteMany({ where: { season: SEASON } });
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.$executeRaw`DELETE FROM "AflMatchResult" WHERE "season" = ${SEASON}`;
  await prisma.playerExternalIdentity.deleteMany({
    where: { playerId: { in: [LINKED_PLAYER_ID, UNVERIFIED_PLAYER_ID] } },
  });
  await prisma.player.deleteMany({
    where: { id: { in: [LINKED_PLAYER_ID, UNVERIFIED_PLAYER_ID] } },
  });
}

describe('AFL ETL PostgreSQL fixture & player stat ingest', () => {
  beforeEach(async () => {
    await cleanup();
    await prisma.player.createMany({
      data: [
        { id: LINKED_PLAYER_ID, name: 'Patrick Cripps', club: 'Carlton', position: 'MID' },
        { id: UNVERIFIED_PLAYER_ID, name: 'Nick Daicos', club: 'Collingwood', position: 'MID' },
      ],
    });
    await prisma.playerExternalIdentity.createMany({
      data: [
        {
          playerId: LINKED_PLAYER_ID,
          provider: 'footywire',
          externalId: 'ply_patrick_cripps',
          verifiedAt: new Date('2026-12-13T00:00:00Z'),
        },
        {
          playerId: UNVERIFIED_PLAYER_ID,
          provider: 'footywire',
          externalId: 'ply_nick_daicos',
          verifiedAt: null,
        },
      ],
    });
  });

  afterAll(async () => {
    await cleanup();
    await pool.end();
  });

  it('ingests fixtures into AflMatch idempotently and powers live-window queries', async () => {
    const now = new Date('1902-03-21T00:00:00Z');
    const first = await ingestFixtureRows(FIXTURE_ROWS, {
      now,
      readStored: (season) => fixtureStore.readStored(season),
      write: (matches) => fixtureStore.write(matches),
    });
    expect(first).toEqual({ matches: 2, written: 2 });

    const stored = await prisma.aflMatch.findMany({
      where: { season: SEASON },
      orderBy: { matchUid: 'asc' },
    });
    expect(stored).toHaveLength(2);
    expect(stored[0]).toMatchObject({
      matchUid: `${SEASON}-R1-CAR-COL`,
      season: SEASON,
      roundNumber: 1,
      homeTeam: 'Carlton',
      awayTeam: 'Collingwood',
      status: 'final',
    });
    expect(stored[1]).toMatchObject({
      matchUid: `${SEASON}-R1-GEE-HAW`,
      status: 'scheduled',
    });

    // Idempotent second run writes nothing.
    const second = await ingestFixtureRows(FIXTURE_ROWS, {
      now,
      readStored: (season) => fixtureStore.readStored(season),
      write: (matches) => fixtureStore.write(matches),
    });
    expect(second).toEqual({ matches: 2, written: 0 });

    // Live-window and recent-start queries see the match that started on 1902-03-20.
    const started = await fixtureStore.hasGameStartingBetween(
      '1902-03-20T00:00:00Z',
      '1902-03-21T00:00:00Z'
    );
    expect(started).toBe(true);
    const windowMatches = await fixtureStore.readLiveWindowMatches(
      '1902-03-20T00:00:00Z',
      '1902-03-21T00:00:00Z'
    );
    expect(windowMatches.some((match) => match.status === 'final')).toBe(true);
  });

  it('names the started matches with no current result, and recent stored ones to re-read', async () => {
    await ingestFixtureRows(FIXTURE_ROWS, {
      now: new Date('1902-03-26T00:00:00Z'),
      readStored: (season) => fixtureStore.readStored(season),
      write: (matches) => fixtureStore.write(matches),
    });
    const deps = { store: pgResultStore(pool), fetchedAt: new Date('1902-03-26T00:00:00Z') };
    const result = (overrides: Partial<ResultSourceRow> = {}): ResultSourceRow => ({
      season: SEASON,
      match_id: '90201',
      round_label: 'Round 1',
      home_team: 'Collingwood', // Footywire has the clubs the other way round.
      away_team: 'Carlton',
      home_points: 80,
      away_points: 90,
      date: '1902-03-20',
      last_home_and_away_round: 24,
      ...overrides,
    });
    const named = async (recheckSince = '1902-03-19T00:00:00Z') =>
      (await fixtureStore.readResultMatches(SEASON, recheckSince, '1902-03-26T00:00:00Z'))
        .map((match) => `${match.matchUid} ${match.stored}`)
        .sort();
    const [carlton, geelong] = [`${SEASON}-R1-CAR-COL`, `${SEASON}-R1-GEE-HAW`];
    expect(await named()).toEqual([`${carlton} false`, `${geelong} false`]);

    // The same clubs in another round do not count.
    await ingestResultRows([result({ round_label: 'Round 2', match_id: '90202' })], deps);
    expect(await named()).toEqual([`${carlton} false`, `${geelong} false`]);

    // Stored once, then corrected: one current row, listed once, and only inside the recheck window.
    await ingestResultRows([result()], deps);
    await ingestResultRows([result({ home_points: 81 })], deps);
    expect(await named()).toEqual([`${carlton} true`, `${geelong} false`]);
    expect(await named('1902-03-22T00:00:00Z')).toEqual([`${geelong} false`]);

    await recordAbandonedResult(
      { season: SEASON, round: 1, homeTeam: 'Geelong', awayTeam: 'Hawthorn' },
      deps
    );
    expect(await named()).toEqual([`${carlton} true`]);
  });

  it('ingests PlayerMatchStat atomically, links only verified identities, and validates matches', async () => {
    await ingestFixtureRows(FIXTURE_ROWS, {
      now: new Date('1902-03-21T00:00:00Z'),
      readStored: (season) => fixtureStore.readStored(season),
      write: (matches) => fixtureStore.write(matches),
    });

    const summary = await ingestPlayerStatRows(
      [
        sampleStatRow(),
        sampleStatRow({
          team: 'Collingwood',
          opposition: 'Carlton',
          player_name: 'Nick Daicos',
          goals: 1,
          behinds: 2,
        }),
        // Scheduled match row should be skipped when backfillMode is false.
        sampleStatRow({
          team: 'Geelong',
          opposition: 'Hawthorn',
          player_name: 'Patrick Dangerfield',
        }),
      ],
      { store: statsStore, backfillMode: false }
    );
    expect(summary).toEqual({ rows: 3, staged: 2, written: 2, skippedUnchanged: 0 });

    const stored = await prisma.playerMatchStat.findMany({
      where: { season: SEASON },
      orderBy: { footywirePlayerUid: 'asc' },
    });
    expect(stored).toHaveLength(2);
    // Unverified Nick Daicos stays playerId: null; verified Patrick Cripps gets canonical FK.
    expect(stored[0]).toMatchObject({
      matchUid: `${SEASON}-R1-CAR-COL`,
      footywirePlayerUid: 'ply_nick_daicos',
      playerId: null,
      disposals: 30,
      togPct: 84.5,
    });
    expect(stored[1]).toMatchObject({
      matchUid: `${SEASON}-R1-CAR-COL`,
      footywirePlayerUid: 'ply_patrick_cripps',
      playerId: LINKED_PLAYER_ID,
    });

    // Idempotent re-ingest skips unchanged rows.
    const repeat = await ingestPlayerStatRows([sampleStatRow()], {
      store: statsStore,
      backfillMode: false,
    });
    expect(repeat).toEqual({ rows: 1, staged: 1, written: 0, skippedUnchanged: 1 });

    // The live guard asks for started matches without stats, and recent ones to re-read.
    const uids = async (recheckSince: string, now = '1902-03-26T00:00:00Z') =>
      (await fixtureStore.readStatsMatches(SEASON, recheckSince, now))
        .map((match) => `${match.matchUid} ${match.stored}`)
        .sort();
    const [stats, missing] = [`${SEASON}-R1-CAR-COL true`, `${SEASON}-R1-GEE-HAW false`];
    expect(await uids('1902-03-19T00:00:00Z')).toEqual([stats, missing]);
    expect(await uids('1902-03-22T00:00:00Z')).toEqual([missing]);
    expect(await uids('1902-03-19T00:00:00Z', '1902-03-22T00:00:00Z')).toEqual([stats]);
    const [first] = await fixtureStore.readStatsMatches(
      SEASON,
      '1902-03-19T00:00:00Z',
      '1902-03-22T00:00:00Z'
    );
    expect(first).toEqual({
      matchUid: `${SEASON}-R1-CAR-COL`,
      roundNumber: 1,
      homeTeam: 'Carlton',
      awayTeam: 'Collingwood',
      startsAt: expect.any(Date),
      status: 'final',
      stored: true,
    });
    const storedMatch = await prisma.aflMatch.findUniqueOrThrow({
      where: { matchUid: `${SEASON}-R1-CAR-COL` },
    });
    expect(first.startsAt.getTime()).toBe(storedMatch.startTimeUtc.getTime());

    // A game recorded as abandoned, or no longer listed, never gets stats.
    await recordAbandonedResult(
      { season: SEASON, round: 1, homeTeam: 'Geelong', awayTeam: 'Hawthorn' },
      { store: pgResultStore(pool), fetchedAt: new Date('1902-03-26T00:00:00Z') }
    );
    expect(await uids('1902-03-22T00:00:00Z')).toEqual([]);
    await prisma.aflMatchResult.deleteMany({ where: { season: SEASON } });
    await prisma.aflMatch.update({
      where: { matchUid: `${SEASON}-R1-GEE-HAW` },
      data: { dataSource: UNLISTED_DATA_SOURCE },
    });
    expect(await uids('1902-03-22T00:00:00Z')).toEqual([]);

    // Missing fixture fails closed before writing anything.
    await expect(
      ingestPlayerStatRows(
        [
          sampleStatRow({
            round: 9,
            team: 'Sydney',
            opposition: 'Richmond',
            player_name: 'Errol Gulden',
          }),
        ],
        { store: statsStore, backfillMode: false }
      )
    ).rejects.toThrow(/No fixture match/);

    // validateMatch reads AflMatch + PlayerMatchStat + AflMatchResult from PostgreSQL.
    const validation = await validateMatch(`${SEASON}-R1-CAR-COL`, pool);
    expect(validation.success).toBe(true);
    expect(validation.stats.totalPlayers).toBe(2);
    expect(validation.stats.scoreValidation.calculated).toEqual({ home: 13, away: 8 });
  });
});
