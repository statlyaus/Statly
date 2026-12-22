#!/usr/bin/env node

// Stops a fantasy release whose migrations are not all applied to the live database. On 2026-12-22 a
// merge shipped code that read Draft.seasonId before the column existed. deploy-fantasy-gcp.yml runs
// this before it builds anything; docs/runbooks/postgresql-cutover.md says what to do when it fails.
//
// The deployer has no database access, so the check runs as a Cloud Run job with the draft worker's
// service account and live image. Migrations the database has and the release lacks are fine: that is
// how a migration looks when it is applied ahead of its merge. Anything unclear fails the gate.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const PROJECT = 'statly-4cbed';
const REGION = 'australia-southeast2';
const JOB = 'statly-fantasy-migration-gate';
const BASELINE = '20261004000000_postgresql_baseline';
const RUNBOOK = 'docs/runbooks/postgresql-cutover.md, "When the migration gate fails"';
const JOB_SCRIPT = 'Scripts/ci/fantasy-migration-gate.job.cjs';

/** The release's fantasy migrations, oldest first. */
export function releaseMigrations(dir = 'prisma/migrations') {
  const names = readdirSync(dir)
    .filter((name) => existsSync(join(dir, name, 'migration.sql')))
    .sort();
  if (!names.includes(BASELINE)) throw new Error(`${dir} does not hold ${BASELINE}.`);
  return names;
}

/** Null when the release may roll out, else the reason it may not. */
export function refusal({ succeeded, exitCode, migrations }) {
  if (succeeded) return null;
  if (exitCode > 20 && exitCode <= 120) {
    const [oldest, ...newer] = migrations.slice(-(exitCode - 20));
    const rest = newer.length ? ` Newer ones that may be missing too: ${newer.join(', ')}.` : '';
    return `The live database is missing migration ${oldest}.${rest}`;
  }
  if (exitCode === 10) return 'The statly_app login may not read _prisma_migrations.';
  return `The migration check did not finish (exit code ${exitCode ?? 'unknown'}).`;
}

function gcloud(...args) {
  return execFileSync(
    'gcloud',
    [...args, `--project=${PROJECT}`, `--region=${REGION}`, '--quiet'],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    }
  ).trim();
}

async function finishedExecution(name) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const { status } = JSON.parse(
      gcloud('run', 'jobs', 'executions', 'describe', name, '--format=json')
    );
    if (status?.completionTime) return status;
    await sleep(5_000);
  }
  throw new Error(`${name} did not finish within 5 minutes.`);
}

async function main() {
  const migrations = releaseMigrations();
  const worker = JSON.parse(
    gcloud(
      'beta',
      'run',
      'worker-pools',
      'describe',
      'statly-fantasy-draft-worker',
      '--format=json'
    )
  ).spec.template.spec;
  const image = worker.containers[0].image;
  if (!image || !worker.serviceAccountName) throw new Error('The live draft worker has no image.');

  // JSON is valid YAML. gcloud splits --args and --set-env-vars on commas, so the script goes in here.
  const envFile = join(process.env.RUNNER_TEMP || tmpdir(), 'fantasy-migration-gate-env.yaml');
  writeFileSync(
    envFile,
    JSON.stringify({
      RELEASE_MIGRATIONS: migrations.join(' '),
      GATE_SCRIPT: readFileSync(JOB_SCRIPT, 'utf8'),
    })
  );
  gcloud(
    ...['run', 'jobs', 'deploy', JOB, `--image=${image}`],
    `--service-account=${worker.serviceAccountName}`,
    `--set-cloudsql-instances=${PROJECT}:${REGION}:statly-fantasy-pg16`,
    '--set-secrets=DATABASE_URL=statly-fantasy-database-url:latest',
    `--env-vars-file=${envFile}`,
    ...['--command=node', '--args=-e,eval(process.env.GATE_SCRIPT)'],
    ...['--tasks=1', '--max-retries=0', '--task-timeout=180s']
  );
  const execution = gcloud(
    ...['run', 'jobs', 'execute', JOB, '--async', '--format=value(metadata.name)']
  );
  if (!execution) throw new Error('Cloud Run did not name the execution.');

  const status = await finishedExecution(execution);
  const succeeded = status.succeededCount === 1;
  const [task] = succeeded
    ? []
    : JSON.parse(
        gcloud(
          ...['run', 'jobs', 'executions', 'tasks', 'list'],
          ...[`--execution=${execution}`, '--format=json']
        )
      );
  const exitCode = task?.status?.lastAttemptResult?.exitCode;
  const reason = refusal({ succeeded, exitCode, migrations });
  if (reason) {
    if (status.logUri) console.log(`Job log: ${status.logUri}`);
    throw new Error(reason);
  }
  console.log(`The live database has all ${migrations.length} migrations in this release.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.log(`::error::Rollout stopped. ${error.message} See ${RUNBOOK}.`);
    process.exit(1);
  });
}
