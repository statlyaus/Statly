import { afterAll, inject } from 'vitest';

import {
  OUTCOMES_SHARED_DATABASE_URL_KEY,
  disposableOutcomesDatabaseName,
  dropDisposableOutcomesDatabase,
  withOutcomesAdminPool,
} from '../testUtils/outcomesParallelDatabases';

/**
 * Databases for a file whose tests each need a schema of their own. A file's own database holds one
 * migrated template copy, so only its first `migrate deploy` is quick; every later schema replays the
 * whole history. Cloning a database takes about a tenth of a second instead.
 *
 * Import this at the top of a test file: its afterAll then runs after the file's own hooks have
 * closed their pools.
 */
const created: string[] = [];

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
