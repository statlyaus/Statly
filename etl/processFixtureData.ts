#!/usr/bin/env node
import { Pool } from 'pg';
import * as readline from 'readline';

import { ingestFixtureRows, type FixtureSourceRow } from './fixtureIngest';
import { pgFixtureStore } from './fixtureStore';

// Reads fetch_fw_fixture.R's NDJSON from stdin and upserts PostgreSQL `AflMatch`. Every row is
// parsed and checked before the first write; any failure exits non-zero with nothing written.

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required to store AFL fixtures');
  }

  const rows: FixtureSourceRow[] = [];
  const lines = readline.createInterface({ input: process.stdin, terminal: false });
  for await (const line of lines) {
    if (line.trim()) rows.push(JSON.parse(line) as FixtureSourceRow);
  }

  const pool = new Pool({ connectionString, max: 1 });
  const store = pgFixtureStore(pool);
  try {
    const round = process.env.FIXTURE_ROUND ? Number(process.env.FIXTURE_ROUND) : undefined;
    const result = await ingestFixtureRows(rows, {
      now: new Date(),
      round,
      readStored: (season) => store.readStored(season),
      write: (matches) => store.write(matches),
    });

    console.log(`Fixture ingest: ${result.matches} matches, ${result.written} written`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Fixture ingest failed:', error);
    process.exitCode = 1;
  });
}
