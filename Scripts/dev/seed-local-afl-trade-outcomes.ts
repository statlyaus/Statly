import { Pool } from 'pg';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { AFL_TRADE_LOCAL_OUTCOMES_DATABASE_URL } from '../../src/server/aflTradeIntelligence/development/localOutcomesRuntime';
import {
  assertLocalAflTradeOutcomesRuntimeIdentity,
  requireLocalAflTradeOutcomesRuntimeNonce,
} from '../../src/server/aflTradeIntelligence/development/localOutcomesRuntimeIdentity';
import { seedLocalAflTradeOutcomeArchive } from '../../src/server/aflTradeIntelligence/development/postgresLocalOutcomeArchiveSeed';
import { createPgAflOutcomeSqlClient } from '../../src/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';

const noncePath = resolve(process.cwd(), '.statly-local/afl-trade-outcomes-runtime-nonce');
const configuredNonce = process.env.STATLY_LOCAL_OUTCOMES_RUNTIME_NONCE?.trim();
const expectedNonce = requireLocalAflTradeOutcomesRuntimeNonce(
  configuredNonce === undefined || configuredNonce === ''
    ? await readFile(noncePath, 'utf8')
    : configuredNonce
);

const pool = new Pool({
  connectionString: AFL_TRADE_LOCAL_OUTCOMES_DATABASE_URL,
  connectionTimeoutMillis: 3_000,
  max: 1,
  statement_timeout: 30_000,
});

try {
  await assertLocalAflTradeOutcomesRuntimeIdentity(
    {
      async query(sql, parameters) {
        const result = await pool.query(sql, parameters);
        return { rows: result.rows as unknown[] };
      },
    },
    expectedNonce
  );
  const client = createPgAflOutcomeSqlClient(pool);
  const result = await seedLocalAflTradeOutcomeArchive(client);
  process.stdout.write(
    `[local-outcomes] ${result.idempotentReplay ? 'Verified' : 'Activated'} factual release ${result.releaseId} with ${result.archivedTradeCount} archived trades; governed rehearsal trade ${result.tradeId}.\n`
  );
} finally {
  await pool.end();
}
