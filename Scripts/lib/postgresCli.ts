import { Pool } from 'pg';

import { createPgAflOutcomeSqlClient } from '../../src/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import type { AflOutcomeSqlClient } from '../../src/server/aflTradeIntelligence/outcomes/postgresOutcomeReleaseRepository';

export function requireAflOutcomesDatabaseUrl(
  env: Readonly<Record<string, string | undefined>>
): string {
  const value = env.AFL_OUTCOMES_DATABASE_URL?.trim();
  if (!value) throw new TypeError('AFL_OUTCOMES_DATABASE_URL is required.');
  return value;
}

export async function connectAflOutcomesClient<TConnection>(
  url: string,
  build: (client: AflOutcomeSqlClient, close: () => Promise<void>) => TConnection
): Promise<TConnection> {
  const pool = new Pool({ connectionString: url });
  return build(createPgAflOutcomeSqlClient(pool), () => pool.end());
}

export function connectAflOutcomesRepository<TRepository>(
  url: string,
  createRepository: (client: AflOutcomeSqlClient) => TRepository
): Promise<{ repository: TRepository; close: () => Promise<void> }> {
  return connectAflOutcomesClient(url, (client, close) => ({
    repository: createRepository(client),
    close,
  }));
}
