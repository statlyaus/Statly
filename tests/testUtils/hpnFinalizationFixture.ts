import { beforeAll } from 'vitest';
import { ANALYZE_HPN_PAV_INPUT_MEMBERS } from '@/server/aflTradeIntelligence/modeling/postgresHpnPavInputRepository';
import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import { registerOutcomesSchema } from '../outcomes-integration/outcomesSchemaHarness';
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
  // The local fitzRoy rehearsal owners only run inside a schema with this disposable naming pattern.
  const { databaseUrl, schemaName, pool } = registerOutcomesSchema(
    'afl_fitzroy_factual_rehearsal',
    {
      adminMax: 2,
      max: 4,
      // A build that waits for another season's locks fails here instead of hanging.
      extraOptions: '-c lock_timeout=20s',
      beforeAllTimeoutMs: 300_000,
    }
  );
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
  return fixture;
}
