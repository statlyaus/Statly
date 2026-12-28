import type { Pool } from 'pg';
import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import type { AflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/postgresOutcomeReleaseRepository';

/**
 * Forces the interleaving where a transaction starts first but reaches its lock last: `overtake`
 * starts later and commits before the client's transaction runs its first query.
 */
export function createOvertakenOutcomeSqlClient(
  pool: Pool,
  overtake: () => Promise<unknown>
): AflOutcomeSqlClient {
  const client = createPgAflOutcomeSqlClient(pool);
  return {
    query: client.query,
    transaction: (work) =>
      client.transaction(async (transaction) => {
        // Registration times are stored in whole milliseconds, so start the later one clearly after.
        await new Promise((resolve) => setTimeout(resolve, 20));
        await overtake();
        return work(transaction);
      }),
  };
}
