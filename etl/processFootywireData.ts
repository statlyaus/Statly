#!/usr/bin/env node
import { Pool } from 'pg';
import * as readline from 'readline';

import { findFixtureMatch, shouldStoreMatchStats } from './fixtureIngest';
import { normalizePlayerRow, toProcessedStats, type PlayerRow } from './normalizePlayerRow';
import {
  completePlayerStatRows,
  computeCanonicalRowChecksum,
  postedMatchUids,
  resolveFootywireClub,
} from './statsIngest';
import {
  pgStatsStore,
  type PreparedPlayerStatRow,
  type StatsStore,
  type StoredFixtureMatch,
} from './statsStore';

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '_');
}

/** Every club names at least this many players; Footywire lists 23 with the substitute. */
const MIN_PLAYERS_PER_CLUB = 22;

/**
 * Throws unless the rows are both clubs' full sides in exactly the expected matches. The live guard
 * takes a match with any stats as fetched, so a half-filled page must not be stored: it would wait a
 * day or more for the next recheck.
 */
function assertCompleteMatches(
  playersByClub: ReadonlyMap<string, ReadonlyMap<string, number>>,
  expected: readonly string[]
): void {
  const unexpected = [...playersByClub.keys()].filter((matchUid) => !expected.includes(matchUid));
  if (unexpected.length > 0) {
    throw new Error(`Footywire stats have rows for unrequested ${unexpected.join(', ')}`);
  }
  for (const matchUid of expected) {
    const clubs = [...(playersByClub.get(matchUid) ?? [])];
    if (clubs.length !== 2 || clubs.some(([, players]) => players < MIN_PLAYERS_PER_CLUB)) {
      const found = clubs.map(([club, players]) => `${club} ${players}`).join(', ') || 'no players';
      throw new Error(`Footywire stats for ${matchUid} are incomplete: ${found}`);
    }
  }
}

export async function ingestPlayerStatRows(
  rows: readonly PlayerRow[],
  options: {
    store: StatsStore;
    backfillMode?: boolean;
    /** When given, the rows must be both clubs' full sides in exactly these matches. */
    matchUids?: readonly string[];
  }
): Promise<{ rows: number; staged: number; written: number; skippedUnchanged: number }> {
  const fixtureByRound = new Map<string, Promise<StoredFixtureMatch[]>>();

  const readRoundFixture = (season: number, round: number): Promise<StoredFixtureMatch[]> => {
    const key = `${season}:${round}`;
    let fixture = fixtureByRound.get(key);
    if (!fixture) {
      fixture = options.store.readRoundFixture(season, round);
      fixture.catch(() => fixtureByRound.delete(key));
      fixtureByRound.set(key, fixture);
    }
    return fixture;
  };

  const stagedByKey = new Map<string, PreparedPlayerStatRow>();
  const playersByClub = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const team = resolveFootywireClub(row.team);
    const opp = resolveFootywireClub(row.opposition);
    const match = findFixtureMatch(
      await readRoundFixture(row.season, row.round),
      team.abbr,
      opp.abbr
    );
    if (!match) {
      throw new Error(
        `No fixture match for ${row.season} round ${row.round} ${row.team} v ${row.opposition}; ` +
          'load the fixture first (npm run fixture)'
      );
    }

    const footywirePlayerUid = `ply_${slugify(row.player_name)}`;
    if (!shouldStoreMatchStats(match.status, options.backfillMode === true)) {
      console.log(
        `Skipping ${match.match_uid}_${footywirePlayerUid} - match status: ${match.status ?? 'missing'}`
      );
      continue;
    }

    const clubs = playersByClub.get(match.match_uid) ?? new Map<string, number>();
    playersByClub.set(match.match_uid, clubs.set(team.abbr, (clubs.get(team.abbr) ?? 0) + 1));

    const sourceChecksum = computeCanonicalRowChecksum(row);
    const stats = toProcessedStats(row);
    const disposals = stats.disposals !== null ? Math.round(stats.disposals) : null;
    const togPct = stats.tog_pct ?? null;

    stagedByKey.set(`${match.match_uid}|${footywirePlayerUid}`, {
      matchUid: match.match_uid,
      footywirePlayerUid,
      season: row.season,
      roundNumber: row.round,
      team: team.name,
      teamAbbr: team.abbr,
      opposition: opp.name,
      oppositionAbbr: opp.abbr,
      playerName: row.player_name,
      stats,
      rawRow: row,
      disposals,
      togPct,
      sourceChecksum,
      dataSource: 'footywire_fitzroy',
    });
  }

  const staged = Array.from(stagedByKey.values());
  if (options.matchUids) assertCompleteMatches(playersByClub, options.matchUids);
  const writeResult = await options.store.upsertStats(staged);
  return {
    rows: rows.length,
    ...writeResult,
  };
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required to store AFL player stats');
  }

  console.log('Starting Footywire ETL processor...');
  console.log('Reading NDJSON from STDIN...');

  const rl = readline.createInterface({
    input: process.stdin,
    terminal: false,
  });

  // Fail closed: parse, verify the trailing `end_of_stats` sentinel, normalize and prepare every
  // row before committing in a single PostgreSQL transaction. Any error aborts with nothing written.
  const parsedLines: unknown[] = [];
  for await (const line of rl) {
    if (!line.trim()) continue;
    parsedLines.push(JSON.parse(line));
  }

  const requested = process.env.STATS_MATCHES;
  const matchUids = requested
    ? postedMatchUids(parsedLines, JSON.parse(requested) as string[])
    : undefined;
  const rows = completePlayerStatRows(parsedLines, matchUids);
  if (rows.length === 0) {
    console.log('\nETL Complete: Footywire has not posted stats for the requested matches yet');
    return;
  }
  const pool = new Pool({ connectionString, max: 1 });
  try {
    const result = await ingestPlayerStatRows(rows, {
      store: pgStatsStore(pool),
      backfillMode: process.env.BACKFILL_MODE === 'true',
      ...(matchUids ? { matchUids } : {}),
    });
    console.log(
      `\nETL Complete: ${result.rows} rows parsed, ${result.staged} staged, ` +
        `${result.written} written, ${result.skippedUnchanged} unchanged`
    );
  } finally {
    await pool.end();
  }
}

// Interrupted runs must exit non-zero so supervisors never mistake an abort for a completed ingest.
process.on('SIGINT', () => {
  console.error('\nReceived SIGINT, aborting ETL processor...');
  process.exit(130);
});

process.on('SIGTERM', () => {
  console.error('\nReceived SIGTERM, aborting ETL processor...');
  process.exit(143);
});

if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal ETL processor error (nothing written during validation):', error);
    process.exitCode = 1;
  });
}

export { normalizePlayerRow };
