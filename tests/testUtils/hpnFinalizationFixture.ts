import { Pool } from 'pg';
import { afterAll, beforeAll } from 'vitest';
import { ANALYZE_HPN_PAV_INPUT_MEMBERS } from '@/server/aflTradeIntelligence/modeling/postgresHpnPavInputRepository';
import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import { runOutcomesPrismaTestCommand } from '../outcomes-integration/outcomesPrismaTestCli';
import { buildAppearanceMembershipHpnInputFixture } from './appearanceMembershipHpnInputFixture';
import { loadPre0240HpnFinalizationDefinition } from './pre0240HpnFinalizationReference';

/**
 * Registers the hooks that build one genuine HPN PAV input set, through every owner, in a schema of
 * its own. The two finalization suites share it and run side by side. `sourceInputSetId` and
 * `pre0240Finalization` are set once the hooks have run.
 *
 * `whileAnotherSeasonIsWritten` builds the input set while a second transaction holds the statistics
 * locks a concurrent season keeps until it commits. The build must not wait for them.
 */
export function registerHpnFinalizationFixture({ whileAnotherSeasonIsWritten = false } = {}) {
  const databaseUrl = process.env.AFL_OUTCOMES_TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error('A disposable AFL_OUTCOMES_TEST_DATABASE_URL is required.');
  // The local fitzRoy rehearsal owners only run inside a schema with this disposable naming pattern.
  const schemaName = `afl_fitzroy_factual_rehearsal_${process.pid}_${Date.now()}`;
  const admin = new Pool({ connectionString: databaseUrl, max: 2 });
  const pool = new Pool({
    connectionString: databaseUrl,
    // A build that waits for another season's locks fails here instead of hanging.
    options: `-c search_path=${schemaName} -c lock_timeout=20s`,
    max: 4,
  });
  const client = createPgAflOutcomeSqlClient(pool);
  const instant = async () => {
    await new Promise((resolve) => setTimeout(resolve, 3));
    return (
      await pool.query<{ at: string }>(
        `SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at`
      )
    ).rows[0]!.at;
  };
  const fixture = { databaseUrl, schemaName, pool, sourceInputSetId: '', pre0240Finalization: '' };

  beforeAll(async () => {
    await admin.query(`CREATE SCHEMA "${schemaName}"`);
    const scoped = new URL(databaseUrl);
    scoped.searchParams.set('schema', schemaName);
    runOutcomesPrismaTestCommand(['migrate', 'deploy'], { databaseUrl: scoped.toString() });
    const otherSeason = whileAnotherSeasonIsWritten ? await pool.connect() : null;
    try {
      await otherSeason?.query('BEGIN');
      await otherSeason?.query(ANALYZE_HPN_PAV_INPUT_MEMBERS);
      const { built } = await buildAppearanceMembershipHpnInputFixture({ pool, client, instant });
      fixture.sourceInputSetId = built.inputSet.inputSetId;
    } finally {
      await otherSeason?.query('ROLLBACK');
      otherSeason?.release();
    }
    fixture.pre0240Finalization = await loadPre0240HpnFinalizationDefinition(pool);
  }, 300_000);
  afterAll(async () => {
    await pool.end();
    try {
      await admin.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      await admin.end();
    }
  });
  return fixture;
}
