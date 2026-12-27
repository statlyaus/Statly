import { Pool } from 'pg';
import { afterAll, beforeAll } from 'vitest';

import { runOutcomesPrismaTestCommand } from './outcomesPrismaTestCli';

export interface OutcomesSchemaHarness {
  readonly databaseUrl: string;
  readonly scopedDatabaseUrl: string;
  readonly schemaName: string;
  readonly admin: Pool;
  readonly pool: Pool;
}

export interface RegisterOutcomesSchemaOptions {
  /** Overrides the generated schema name instead of `<prefix>_<pid>_<timestamp>`. */
  schemaName?: string;
  /** Maximum connections for the schema-scoped pool. */
  max?: number;
  /** Maximum connections for the admin pool. */
  adminMax?: number;
  /** Extra PostgreSQL connection options appended after `-c search_path=<schema>`. */
  extraOptions?: string;
  /** Vitest `beforeAll` hook timeout in ms (defaults to 120_000). */
  beforeAllTimeoutMs?: number;
  /** Vitest `afterAll` hook timeout in ms. */
  afterAllTimeoutMs?: number;
  /** Optional cleanup run with `admin` after `DROP SCHEMA ... CASCADE` and before `admin.end()`. */
  afterDrop?: (admin: Pool) => Promise<void>;
}

/**
 * Registers `beforeAll` and `afterAll` hooks for one isolated, migrated PostgreSQL schema inside
 * the file's disposable outcomes database.
 *
 * Because `vitest.config.outcomes-int.ts` runs hooks in stack order (`sequence.hooks = 'stack'`),
 * calling this before any file-level `beforeAll`/`afterAll` ensures the schema is created and
 * migrated before later `beforeAll` hooks run, and dropped after later `afterAll` hooks finish.
 */
export function registerOutcomesSchema(
  schemaPrefix: string,
  options: RegisterOutcomesSchemaOptions = {}
): OutcomesSchemaHarness {
  const databaseUrl = process.env.AFL_OUTCOMES_TEST_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('A disposable AFL_OUTCOMES_TEST_DATABASE_URL is required.');
  }

  const schemaName = options.schemaName ?? `${schemaPrefix}_${process.pid}_${Date.now()}`;
  const scoped = new URL(databaseUrl);
  scoped.searchParams.set('schema', schemaName);
  const scopedDatabaseUrl = scoped.toString();

  const admin = new Pool({
    connectionString: databaseUrl,
    ...(options.adminMax !== undefined ? { max: options.adminMax } : {}),
  });
  const poolOptions = options.extraOptions
    ? `-c search_path=${schemaName} ${options.extraOptions}`
    : `-c search_path=${schemaName}`;
  const pool = new Pool({
    connectionString: databaseUrl,
    options: poolOptions,
    ...(options.max !== undefined ? { max: options.max } : {}),
  });

  beforeAll(async () => {
    await admin.query(`CREATE SCHEMA "${schemaName}"`);
    runOutcomesPrismaTestCommand(['migrate', 'deploy'], { databaseUrl: scopedDatabaseUrl });
  }, options.beforeAllTimeoutMs ?? 120_000);

  afterAll(async () => {
    const failures: unknown[] = [];
    try {
      await pool.end();
    } catch (error) {
      failures.push(error);
    }
    try {
      await admin.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } catch (error) {
      failures.push(error);
    }
    if (options.afterDrop) {
      try {
        await options.afterDrop(admin);
      } catch (error) {
        failures.push(error);
      }
    }
    try {
      await admin.end();
    } catch (error) {
      failures.push(error);
    }
    if (failures.length > 0) {
      throw new AggregateError(
        failures,
        `Disposable PostgreSQL cleanup failed for "${schemaName}".`
      );
    }
  }, options.afterAllTimeoutMs);

  return { databaseUrl, scopedDatabaseUrl, schemaName, admin, pool };
}
