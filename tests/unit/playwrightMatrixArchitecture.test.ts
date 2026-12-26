import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { browserShard } from '../testUtils/e2eShard';

const root = process.cwd();

function read(path: string): string {
  return readFileSync(join(root, path), 'utf8');
}

function workflowJob(workflow: string, job: string, nextJob: string): string {
  const start = workflow.indexOf(`\n  ${job}:`);
  const end = workflow.indexOf(`\n  ${nextJob}:`, start + 1);

  expect(start, `Missing ${job} CI job`).toBeGreaterThanOrEqual(0);
  expect(end, `Missing ${nextJob} CI job after ${job}`).toBeGreaterThan(start);
  return workflow.slice(start, end);
}

describe('Playwright browser matrix', () => {
  it('runs the full suite in Chromium and smoke coverage in Firefox and WebKit', () => {
    const config = read('playwright.config.ts');

    expect(config).toContain("name: 'chromium'");
    expect(config).toContain("name: 'firefox-smoke'");
    expect(config).toContain("name: 'webkit-smoke'");
    expect(config.match(/testMatch: \/\\\.smoke\\\.test\\\.ts\$\//g)).toHaveLength(2);
    expect(config).toContain("devices['Desktop Firefox']");
    expect(config).toContain("devices['Desktop Safari']");
  });

  it('keeps the draft worker explicit and selects worker coverage by capability tag', () => {
    const config = read('playwright.config.ts');
    const packageJson = read('package.json');
    const timerTest = read('tests/e2e/draft-timer-worker.test.ts');

    expect(config).toContain("process.env.PLAYWRIGHT_WITH_DRAFT_WORKER === 'true'");
    expect(config).not.toContain("PLAYWRIGHT_WITH_DRAFT_WORKER !== 'false'");
    expect(packageJson).toContain('playwright test --grep-invert @draft-worker');
    expect(packageJson).toContain('playwright test --grep @draft-worker --project=chromium');
    expect(timerTest).toContain("{ tag: '@draft-worker' }");
    expect(timerTest).toContain("process.env.PLAYWRIGHT_WITH_DRAFT_WORKER !== 'true'");
    expect(timerTest).toContain('db: database');
  });

  it('keeps 264-pick persistence coverage in integration and browser coverage representative', () => {
    const integrationTest = read('tests/integration/draftFullConvergence.test.ts');
    const lifecycleTest = read('tests/e2e/draft-lifecycle.test.ts');

    expect(integrationTest).toContain('teamCount: 12');
    expect(integrationTest).toContain('rosterSize: 22');
    expect(integrationTest).toContain('totalPicks: 264');
    expect(integrationTest).toMatch(
      /new DraftApplicationService\(\s*new RosterProjectionService\(\s*prisma\s*\)\s*\)/
    );
    expect(integrationTest).toContain('leagueRosterPlayer.findMany');
    expect(integrationTest).not.toContain('page.request');

    expect(lifecycleTest).toContain("toContainText('Pick 1 of 4')");
    expect(lifecycleTest).toContain('seedDraftLifecycleFixture');
    expect(lifecycleTest).toContain("getByText('Draft is complete')");
    // Old roster links open My Team, which shows the drafted squad and the round lineup.
    expect(lifecycleTest).toContain("getByRole('heading', { level: 2, name: 'My team' })");
    expect(lifecycleTest).toContain("getByRole('region', { name: 'Lineup readiness' })");
    expect(existsSync(join(root, 'tests/e2e/draft-full-soak.test.ts'))).toBe(false);
    expect(existsSync(join(root, 'tests/e2e/helpers/fullDraftSoakFixture.ts'))).toBe(false);
  });

  it('runs every browser test file of every project in exactly one shard', () => {
    const projects = [
      { name: 'chromium', testMatch: /\.test\.ts$/ },
      { name: 'firefox-smoke', testMatch: /\.smoke\.test\.ts$/ },
      { name: 'webkit-smoke', testMatch: /\.smoke\.test\.ts$/ },
    ];
    const split = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        browserShard(projects, `${index + 1}/${count}`).flatMap(({ name, testMatch }) =>
          testMatch.map((file) => `${name} ${file}`)
        )
      );
    const everything = split(1).flat().sort();
    const e2eFiles = readdirSync(join(root, 'tests/e2e')).filter((file) =>
      file.endsWith('.test.ts')
    );

    expect(everything.filter((unit) => unit.startsWith('chromium '))).toHaveLength(e2eFiles.length);
    expect(split(5).flat().sort()).toEqual(everything);
    expect(split(5).every((shard) => shard.length > 0)).toBe(true);
    // Only the last shard installs WebKit.
    const hasWebkit = (shard: string[]) => shard.some((unit) => unit.startsWith('webkit-smoke '));
    expect(split(5).map(hasWebkit)).toEqual([false, false, false, false, true]);
    for (const shard of ['', '0/4', '5/4', '1/0', '1', '998/999']) {
      expect(() => browserShard(projects, shard)).toThrow('PLAYWRIGHT_SHARD');
    }
  });

  it.each([
    ['unit-tests', 'integration-tests'],
    ['outcomes-postgres', 'unit-tests'],
    ['browser-tests', 'draft-worker-e2e'],
  ])('starts every shard the %s job splits into', (job, nextJob) => {
    const definition = workflowJob(read('.github/workflows/ci.yml'), job, nextJob);
    const shards = /shard: \[([\d, ]+)\]/.exec(definition)?.[1].split(', ').map(Number) ?? [];
    const totals = [...definition.matchAll(/matrix\.shard \}\}\/(\d+)/g)].map((match) =>
      Number(match[1])
    );

    // A matrix shorter than the total would pass without running the missing shards' tests.
    expect(shards).toEqual(shards.map((_, index) => index + 1));
    expect(totals.length).toBeGreaterThanOrEqual(2);
    expect(new Set(totals)).toEqual(new Set([shards.length]));
  });

  it('isolates the standard browser matrix from required draft-worker coverage in CI', () => {
    const workflow = read('.github/workflows/ci.yml');
    const testsJob = workflowJob(workflow, 'browser-tests', 'draft-worker-e2e');
    const workerJob = workflowJob(workflow, 'draft-worker-e2e', 'build');
    const gateJob = workflow.slice(workflow.indexOf('\n  ci-gate:'));

    expect(testsJob).toContain("PLAYWRIGHT_WITH_DRAFT_WORKER: 'false'");
    // The standard matrix runs test:e2e through the flaky-test quarantine runner, which keeps the
    // draft-worker exclusion when it adds its own --grep-invert.
    expect(testsJob).toContain('node Scripts/ci/quarantine.mjs run e2e blocking');
    expect(testsJob).toContain('node Scripts/ci/quarantine.mjs run e2e quarantined');
    const quarantine = read('Scripts/ci/quarantine.mjs');
    expect(quarantine).toContain("e2e: { script: 'test:e2e', runner: 'playwright' }");
    expect(quarantine).toContain('`@draft-worker|${names}`');
    expect(read('package.json')).toContain(
      '"test:e2e": "playwright test --grep-invert @draft-worker"'
    );
    expect(testsJob).toContain('shard: [1, 2, 3, 4, 5]');
    expect(testsJob).toContain(
      "matrix.shard == 5 && '--with-deps chromium firefox webkit' || 'chromium firefox'"
    );

    expect(workerJob).toContain('image: postgres:16-alpine');
    expect(workerJob).toContain(
      'DATABASE_URL_TEST: postgresql://statly_test:statly_test@localhost:5432/statly_fantasy_test'
    );
    expect(workerJob).toContain("PLAYWRIGHT_WITH_DRAFT_WORKER: 'true'");
    expect(workerJob).toContain('npx playwright install --only-shell chromium');
    expect(workerJob).toContain('npm run test:e2e:draft-worker');
    expect(workerJob).toContain('name: draft-worker-test-artifacts');
    expect(gateJob).toContain('- draft-worker-e2e');
  });
});
