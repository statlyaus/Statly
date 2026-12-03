#!/usr/bin/env node

// Weekly flaky-test report. A CI run that failed and then passed on a rerun of the same commit is a
// flake: this lists what failed in those earlier attempts (the test, when the log names one, else
// the job and step) and marks repeat offenders as quarantine candidates for tests/quarantine.json.
// Read-only: it prints Markdown and changes nothing. The Flaky test report workflow posts it to one
// issue each week. See "Flaky-test quarantine" in docs/development/testing.md.
//
//   GITHUB_REPOSITORY=owner/name node Scripts/ci/flaky-report.mjs [--days 7]

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { fullName, readQuarantine } from './quarantine.mjs';

// Vitest may tag the line with its project name: ` FAIL   unit  tests/unit/x.test.ts > describe > title`.
const VITEST_FAIL = /^\s*FAIL\s+(?:[\w-]+\s+)?(\S+\.(?:test|spec)\.[cm]?[jt]sx?)\s+>\s+(.+?)\s*$/;
const PLAYWRIGHT_FAIL =
  /✘\s+\d+\s+\[[^\]]+\]\s+›\s+(\S+?):\d+:\d+\s+›\s+(.+?)(?:\s+\(retry #\d+\))?\s+\([\d.]+m?s\)\s*$/;

/** Failing tests named in a job log: `file › title` keys, one per test. */
export function failedTests(log) {
  const found = new Set();
  for (const raw of log.split('\n')) {
    // Strip the runner's timestamp prefix.
    const line = raw
      .replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s/, '')
      // eslint-disable-next-line no-control-regex -- colour codes in CI logs
      .replace(/\x1b\[[0-9;]*m/g, '');
    const match = VITEST_FAIL.exec(line) ?? PLAYWRIGHT_FAIL.exec(line);
    if (match) found.add(`${match[1]} › ${match[2].replace(/\s+[>›]\s+/g, ' ')}`);
  }
  return [...found];
}

/**
 * Count flakes. `failures` holds one entry per failed job in an attempt that a later attempt of the
 * same run fixed: `{ run, job, step, tests, branch }`. A key counts once per run, however many
 * attempts or jobs it failed in.
 */
export function tally(failures, quarantined = new Set()) {
  const counts = new Map();
  for (const failure of failures) {
    const keys = failure.tests.length
      ? failure.tests
      : [`${failure.job} / ${failure.step ?? 'unknown step'}`];
    for (const key of new Set(keys)) {
      const entry = counts.get(key) ?? {
        key,
        test: failure.tests.length > 0,
        runIds: new Set(),
        branches: new Set(),
      };
      entry.runIds.add(failure.run);
      entry.branches.add(failure.branch);
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .map(({ runIds, ...entry }) => ({
      ...entry,
      runs: runIds.size,
      quarantined: quarantined.has(entry.key),
    }))
    .sort((a, b) => b.runs - a.runs || a.key.localeCompare(b.key));
}

export function toMarkdown(rows, { days, runs, since }) {
  const lines = [`Flaky-test report for the ${days} days since ${since}.`, ''];
  if (rows.length === 0) {
    lines.push(`No CI run failed and then passed on a rerun (${runs} reruns checked).`);
    return lines.join('\n');
  }
  lines.push(
    `${runs} CI run(s) failed and then passed on a rerun of the same commit. What failed first:`,
    '',
    '| Runs | Failed | Kind | Branches | Note |',
    '| ---: | --- | --- | --- | --- |'
  );
  for (const row of rows) {
    const note = row.quarantined
      ? 'already quarantined'
      : row.test && row.runs >= 2
        ? 'quarantine candidate'
        : '';
    const branches = [...row.branches].slice(0, 3).join(', ');
    lines.push(
      `| ${row.runs} | \`${row.key.replaceAll('|', '\\|')}\` | ${row.test ? 'test' : 'job step'} | ${branches} | ${note} |`
    );
  }
  lines.push(
    '',
    'A test that flaked in two or more runs is a quarantine candidate: open an issue for it and add an entry to `tests/quarantine.json` (see "Flaky-test quarantine" in `docs/development/testing.md`). A job step with no test named (an install or setup step) is an infrastructure flake; a rerun of the failed jobs is the fix.'
  );
  return lines.join('\n');
}

function gh(args) {
  const result = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`gh ${args.join(' ')}: ${result.stderr.trim()}`);
  return result.stdout;
}

function collect(repo, since) {
  const runs = JSON.parse(
    gh([
      'api',
      '--paginate',
      '--slurp',
      `repos/${repo}/actions/workflows/ci.yml/runs?created=>=${since}&status=success&per_page=100`,
    ])
  )
    .flatMap((page) => page.workflow_runs)
    .filter((run) => run.run_attempt > 1 && run.conclusion === 'success');
  const failures = [];
  for (const run of runs) {
    for (let attempt = 1; attempt < run.run_attempt; attempt += 1) {
      const { jobs } = JSON.parse(
        gh(['api', `repos/${repo}/actions/runs/${run.id}/attempts/${attempt}/jobs?per_page=100`])
      );
      for (const job of jobs) {
        if (job.conclusion !== 'failure' || job.name === 'CI Gate') continue;
        const step = job.steps?.find((s) => s.conclusion === 'failure')?.name;
        let log = '';
        try {
          log = gh(['api', `repos/${repo}/actions/jobs/${job.id}/logs`]);
        } catch {
          // Logs expire after the retention period; the job and step still count.
        }
        failures.push({
          run: run.id,
          job: job.name,
          step,
          tests: failedTests(log),
          branch: run.head_branch,
        });
      }
    }
  }
  return { runs: runs.length, failures };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repo = process.env.GITHUB_REPOSITORY ?? 'statlyaus/Statly';
  const flag = process.argv.indexOf('--days');
  const days = flag > 0 ? Number(process.argv[flag + 1]) : 7;
  if (!Number.isInteger(days) || days < 1) throw new Error('--days takes a whole number.');
  const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const quarantined = new Set(
    readQuarantine().map((entry) => `${entry.file} › ${fullName(entry)}`)
  );
  const { runs, failures } = collect(repo, since);
  console.log(toMarkdown(tally(failures, quarantined), { days, runs, since }));
}
