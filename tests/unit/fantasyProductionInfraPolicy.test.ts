import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const infraDir = join(process.cwd(), 'infrastructure/fantasy-production');

function readInfra(file: string): string {
  return readFileSync(join(infraDir, file), 'utf8');
}

describe('fantasy production GCP infrastructure policy', () => {
  it('pins OpenTofu 1.12.5 and restricts deployment to Australian GCP regions', () => {
    const versions = readInfra('versions.tf');
    const variables = readInfra('variables.tf');

    expect(versions).toContain('required_version = "= 1.12.5"');
    expect(variables).toContain('default     = "australia-southeast2"');
    expect(variables).toContain(
      'contains(["australia-southeast1", "australia-southeast2"], var.gcp_region)'
    );
  });

  it('enforces PostgreSQL 16, TLS-only, backups, PITR, deletion protection, and non-superuser roles', () => {
    const database = readInfra('database.tf');

    expect(database).toContain('database_version    = "POSTGRES_16"');
    expect(database).toContain('ssl_mode     = "ENCRYPTED_ONLY"');
    expect(database).toContain('point_in_time_recovery_enabled = true');
    expect(database).toContain('deletion_protection = var.database_deletion_protection');
    expect(database).toMatch(/^\s*deletion_protection_enabled\s*=\s*true$/m);
    expect(database).toContain('prevent_destroy = true');
    expect(database).toContain('name            = "statly_app"');
    expect(database).toContain('name            = "statly_migrate"');
    expect(database).not.toMatch(/name\s*=\s*"postgres"/);
  });

  it('keeps the direct migration secret isolated from every runtime service account and container', () => {
    const iam = readInfra('iam.tf');
    const compute = readInfra('compute.tf');

    expect(iam).not.toContain('"direct_database_url"');
    expect(compute).not.toContain('direct_database_url');
  });

  it('enforces hard Cloud Run scaling caps, Prisma connection budgets, and free billing alerts', () => {
    const compute = readInfra('compute.tf');
    const budget = readInfra('budget.tf');
    const variables = readInfra('variables.tf');

    expect(variables).toContain('variable "web_max_instances"');
    expect(variables).toContain('variable "socket_max_instances"');
    expect(variables).toContain('variable "worker_instance_count"');
    expect(compute).toContain('max_instance_count = var.web_max_instances');
    expect(compute).toContain('max_instance_count = var.socket_max_instances');
    expect(compute).toContain('manual_instance_count = var.worker_instance_count');
    expect(compute).toContain('name  = "PRISMA_CONNECTION_LIMIT"');
    expect(compute).toContain('session_affinity = true');

    expect(budget).toContain('resource "google_billing_budget" "fantasy_credit_guard"');
    expect(budget).toContain('threshold_percent = 0.25');
    expect(budget).toContain('threshold_percent = 0.625');
    expect(budget).toContain('threshold_percent = 0.95');
    expect(budget).toContain('prevent_destroy = true');
  });

  it('keeps the live Sydney website when adding a copy in another city', () => {
    const compute = readInfra('compute.tf');
    const workflow = readFileSync(
      join(process.cwd(), '.github/workflows/deploy-fantasy-gcp.yml'),
      'utf8'
    );
    const regions = /variable "web_regions"[\s\S]*?default\s*=\s*\[([^\]]+)\]/.exec(
      readInfra('variables.tf')
    )?.[1];

    // Without a move for each, an apply deletes the live service and makes a new one.
    for (const resource of [
      'google_cloud_run_v2_service.web',
      'google_cloud_run_v2_service_iam_member.web_public',
    ]) {
      expect(compute).toContain(
        `  from = ${resource}\n  to   = ${resource}["australia-southeast1"]\n`
      );
    }
    // A city the release does not know about would keep serving an old website.
    expect(/^ {2}WEB_REGIONS: (.+)$/m.exec(workflow)?.[1].split(' ').sort()).toEqual(
      regions?.match(/[a-z]+-[a-z]+\d/g)?.sort()
    );
  });

  it('keeps Redis Memorystore optional with noeviction and TLS when enabled', () => {
    const variables = readInfra('variables.tf');
    const redis = readInfra('redis.tf');

    expect(variables).toMatch(/variable "use_gcp_memorystore"[\s\S]*?default\s*=\s*false/);
    expect(redis).toContain('transit_encryption_mode = "SERVER_AUTHENTICATION"');
    expect(redis).toContain('maxmemory-policy = "noeviction"');
  });

  it('deploys all 11 cron schedules and ETL trigger paused by default using OIDC without static secrets', () => {
    const scheduler = readInfra('scheduler.tf');
    const variables = readInfra('variables.tf');

    const schedulerWithoutComments = scheduler
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('#'))
      .join('\n');

    expect(variables).toMatch(/variable "enable_schedules"[^}]*?default\s*=\s*false/);
    expect(scheduler).toContain('paused           = !var.enable_schedules');
    // The ETL and the draft worker cost money while they run, so an apply that names neither leaves
    // both off, and turning the crons on does not start the ETL.
    expect(variables).toMatch(/variable "enable_etl_schedule"[^}]*?default\s*=\s*false/);
    expect(scheduler).toMatch(
      /"google_cloud_scheduler_job" "etl"[\s\S]*?paused\s*=\s*!var\.enable_etl_schedule/
    );
    expect(variables).toMatch(/variable "worker_instance_count"[^}]*?default\s*=\s*0\n/);
    expect(scheduler).toContain('oidc_token {');
    expect(schedulerWithoutComments).not.toContain('CRON_SECRET');
    expect(schedulerWithoutComments).not.toMatch(/Authorization/i);
    for (const path of [
      '/api/cron/waivers',
      '/api/cron/scoring',
      '/api/cron/trades',
      '/api/cron/bloodsucker',
      '/api/cron/afl-results',
      '/api/cron/injuries',
      '/api/cron/reminders',
      '/api/cron/draft-worker',
      '/api/cron/notifications/email',
      '/api/cron/daily',
      '/api/cron/prune-lobby',
    ]) {
      expect(scheduler).toContain(`path        = "${path}"`);
    }
  });

  it('lets the web service start the draft worker job and do nothing else to Cloud Run', () => {
    const iam = readInfra('iam.tf');
    const compute = readInfra('compute.tf');
    const grants = iam
      .split(/\nresource /)
      .filter((block) => block.includes('google_service_account.workload["web"]'));

    // The job name, the role and the env the web service reads, or the switch does nothing.
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatch(/^"google_cloud_run_v2_job_iam_member"/);
    expect(grants[0]).toMatch(/name\s*=\s*google_cloud_run_v2_job\.draft_worker\.name/);
    expect(grants[0]).toMatch(/role\s*=\s*"roles\/run\.invoker"/);
    expect(compute).toMatch(
      /name\s*=\s*"DRAFT_WORKER_JOB"\s*value\s*=\s*google_cloud_run_v2_job\.draft_worker\.id/
    );
    // Without this the job would run, and cost money, until its 24-hour timeout.
    expect(
      compute.slice(compute.indexOf('resource "google_cloud_run_v2_job" "draft_worker"'))
    ).toMatch(/name\s*=\s*"DRAFT_WORKER_EXIT_WHEN_IDLE"\s*value\s*=\s*"true"/);
    expect(
      readFileSync(join(process.cwd(), 'src/server/workers/enhancedDraftWorker.ts'), 'utf8')
    ).toContain("process.env.DRAFT_WORKER_EXIT_WHEN_IDLE === 'true'");
  });

  it('runs the ETL on every AFL match day, Monday public holidays included', () => {
    const scheduler = readInfra('scheduler.tf');
    const etlJob = scheduler.slice(scheduler.indexOf('match_windows = {'));
    const schedule = /schedule\s*=\s*"0 [\d,]+ \* \* ([\d,]+)"/.exec(etlJob)?.[1];

    // Cron day numbers: 0 Sunday, 1 Monday, 4 Thursday, 5 Friday, 6 Saturday.
    expect(schedule?.split(',').sort()).toEqual(['0', '1', '4', '5', '6']);
  });

  it('runs the ETL for the Wednesday game that opens the 2027 season', () => {
    const etlJobs = readInfra('scheduler.tf').split('opening_night = {')[1];

    expect(etlJobs).toMatch(/schedule\s*=\s*"0 18 17 3 \*"/);
    expect(etlJobs).toMatch(/time_zone\s*=\s*"Australia\/Melbourne"/);
  });

  it('keeps etl/deploy.sh aligned with Australian region, 1Gi memory, and Cloud SQL support', () => {
    const deploySh = readFileSync(join(process.cwd(), 'etl/deploy.sh'), 'utf8');

    expect(deploySh).toContain('REGION=${DEPLOY_REGION:-"australia-southeast2"}');
    expect(deploySh).toContain('ETL_MEMORY=${ETL_MEMORY:-"1Gi"}');
    expect(deploySh).toContain('--set-cloudsql-instances=');
    expect(deploySh).not.toContain('us-central1');
    expect(deploySh).not.toContain('FIREBASE_SERVICE_ACCOUNT_JSON_BASE64');
  });

  it('keeps the ETL workload and Cloud Run Job free of unused Firebase Admin credentials', () => {
    const iam = readInfra('iam.tf');
    const compute = readInfra('compute.tf');
    const etlIamBlock = iam.slice(iam.indexOf('    etl = {'), iam.indexOf('    scheduler = {'));
    const etlJobBlock = compute.slice(compute.indexOf('resource "google_cloud_run_v2_job" "etl"'));

    expect(etlIamBlock).toContain('"database_url"');
    expect(etlIamBlock).not.toContain('firebase_admin_sa');
    expect(etlJobBlock).toContain('name = "DATABASE_URL"');
    expect(etlJobBlock).not.toContain('FIREBASE_SERVICE_ACCOUNT_JSON_BASE64');
    expect(etlJobBlock).not.toContain('firebase_admin_sa');
  });
});
