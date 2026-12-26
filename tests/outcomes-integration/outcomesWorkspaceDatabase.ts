import { Pool } from 'pg';
import { afterAll, inject } from 'vitest';

import {
  OUTCOMES_SHARED_DATABASE_URL_KEY,
  disposableOutcomesDatabaseName,
  dropDisposableOutcomesDatabase,
  withOutcomesAdminPool,
} from '../testUtils/outcomesParallelDatabases';
import { deployOutcomesHistoryBefore } from './outcomesPreMigrationWorkspace';

/**
 * Databases for a file whose tests each need a schema of their own. A file's own database holds one
 * migrated template copy, so only its first `migrate deploy` is quick; every later schema replays the
 * whole history. Cloning a database takes about a tenth of a second instead.
 *
 * Import this at the top of a test file: its afterAll then runs after the file's own hooks have
 * closed their pools.
 */
const created: string[] = [];
const histories = new Map<string, Promise<{ name: string; migrationSql: string }>>();

afterAll(async () => {
  if (created.length === 0) return;
  await withOutcomesAdminPool(sharedDatabaseUrl(), async (admin) => {
    for (const name of created) await dropDisposableOutcomesDatabase(admin, name);
  });
}, 120_000);

function sharedDatabaseUrl(): string {
  const url = process.env[OUTCOMES_SHARED_DATABASE_URL_KEY];
  if (!url) throw new Error('A disposable AFL_OUTCOMES_TEST_DATABASE_URL is required.');
  return url;
}

function urlFor(name: string, schema?: string): string {
  const url = new URL(sharedDatabaseUrl());
  url.pathname = `/${name}`;
  if (schema !== undefined) url.searchParams.set('schema', schema);
  return url.toString();
}

async function createDatabase(template: string | null): Promise<string> {
  const name = disposableOutcomesDatabaseName();
  await withOutcomesAdminPool(sharedDatabaseUrl(), (admin) =>
    admin.query(`CREATE DATABASE "${name}"${template ? ` TEMPLATE "${template}"` : ''}`)
  );
  created.push(name);
  return name;
}

/**
 * The URL of a new database whose first `migrate deploy` adopts the migrated template. When global
 * setup could not verify the template, the database is empty and the deploy replays the history.
 */
export async function createOutcomesWorkspaceDatabase(): Promise<string> {
  return urlFor(await createDatabase(inject('outcomesTemplateDatabase')));
}

/**
 * Drops a workspace database before the file ends. A migrated one takes about 29 MB, and the local
 * harness keeps its data on a 1 GB tmpfs, so a file with many cases drops each as it finishes.
 */
export async function dropOutcomesWorkspaceDatabase(databaseUrl: string): Promise<void> {
  const name = new URL(databaseUrl).pathname.slice(1);
  if (!created.includes(name)) throw new Error('Only a workspace database can be dropped here.');
  await withOutcomesAdminPool(sharedDatabaseUrl(), (admin) =>
    dropDisposableOutcomesDatabase(admin, name)
  );
  created.splice(created.indexOf(name), 1);
}

/**
 * A new database holding `schema` with the history as it stood just before `migration`, and that
 * migration's SQL. The history is deployed once per file; each call clones the result.
 */
export async function createOutcomesDatabaseBefore(
  migration: string,
  schema: string
): Promise<{ databaseUrl: string; migrationSql: string }> {
  const key = `${migration}:${schema}`;
  const history = histories.get(key) ?? deployHistory(migration, schema);
  histories.set(key, history);
  const { name, migrationSql } = await history;
  return { databaseUrl: urlFor(await createDatabase(name)), migrationSql };
}

async function deployHistory(migration: string, schema: string) {
  const name = await createDatabase(null);
  const pool = new Pool({
    connectionString: urlFor(name),
    options: `-c search_path=${schema}`,
    max: 1,
  });
  try {
    const history = await deployOutcomesHistoryBefore(migration, urlFor(name, schema), pool);
    await history.cleanup();
    return { name, migrationSql: history.migrationSql };
  } finally {
    // PostgreSQL refuses to clone a database that still has a connection.
    await pool.end();
  }
}
