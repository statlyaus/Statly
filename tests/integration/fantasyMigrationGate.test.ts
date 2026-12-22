/**
 * The deploy gate's job script against PostgreSQL. It reads `_prisma_migrations` in a schema of its
 * own, so the shared test database keeps its real migration history.
 */
import { spawnSync } from 'node:child_process';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';

import { refusal } from '../../Scripts/ci/fantasy-migration-gate.mjs';

const SCHEMA = 'migration_gate_test';
const RELEASE = ['20260101000000_first', '20260102000000_second', '20260103000000_third'];

function gate(databaseUrl = gateUrl()) {
  const job = spawnSync('node', ['Scripts/ci/fantasy-migration-gate.job.cjs'], {
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: databaseUrl, RELEASE_MIGRATIONS: RELEASE.join(' ') },
  });
  const exitCode = job.status ?? undefined;
  return {
    refused: refusal({ succeeded: exitCode === 0, exitCode, migrations: RELEASE }),
    output: job.stdout + job.stderr,
  };
}

function gateUrl() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  url.searchParams.set('schema', SCHEMA);
  return url.toString();
}

async function record(name: string, finished = true, rolledBack = false) {
  await prisma.$executeRawUnsafe(
    `INSERT INTO ${SCHEMA}._prisma_migrations VALUES
     ('${name}', ${finished ? 'now()' : 'NULL'}, ${rolledBack ? 'now()' : 'NULL'})`
  );
}

beforeAll(async () => {
  await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await prisma.$executeRawUnsafe(`CREATE SCHEMA ${SCHEMA}`);
  await prisma.$executeRawUnsafe(
    `CREATE TABLE ${SCHEMA}._prisma_migrations
     (migration_name text, finished_at timestamptz, rolled_back_at timestamptz)`
  );
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE ${SCHEMA}._prisma_migrations`);
});

afterAll(async () => {
  await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
});

describe('fantasy migration gate', () => {
  it('passes a database that has every migration, even one the release lacks', async () => {
    for (const name of [...RELEASE, '20260104000000_applied_ahead_of_its_merge'])
      await record(name);

    expect(gate().refused).toBeNull();
  });

  it('refuses the release and names the missing migration', async () => {
    await record(RELEASE[0]);
    await record(RELEASE[1]);

    const { refused, output } = gate();
    expect(refused).toBe('The live database is missing migration 20260103000000_third.');
    expect(output).toContain('Missing migrations: 20260103000000_third');
  });

  it('names the oldest gap and logs the exact list', async () => {
    await record(RELEASE[1]);

    const { refused, output } = gate();
    expect(refused).toContain('missing migration 20260101000000_first.');
    expect(output).toContain('Missing migrations: 20260101000000_first 20260103000000_third');
  });

  it('counts a failed or rolled-back migration as missing', async () => {
    await record(RELEASE[0]);
    await record(RELEASE[1], false);
    await record(RELEASE[2], true, true);

    expect(gate().output).toContain(
      'Missing migrations: 20260102000000_second 20260103000000_third'
    );
  });

  it('refuses when the database cannot be read, without printing the connection string', () => {
    const { refused, output } = gate('postgresql://someone:hunter2@127.0.0.1:1/nowhere');

    expect(refused).toBe('The migration check did not finish (exit code 1).');
    expect(output).toContain('P1001');
    expect(output).not.toMatch(/hunter2|someone|127\.0\.0\.1/);
  });
});
