import { describe, expect, it } from 'vitest';

import { failedTests, tally, toMarkdown } from '../../Scripts/ci/flaky-report.mjs';

describe('flaky-report', () => {
  it('reads failing vitest and Playwright tests out of a CI log', () => {
    const log = [
      '2026-12-01T12:00:16.4Z \x1b[31m FAIL \x1b[39m  unit  tests/unit/a.test.ts > Executor > waits for the child',
      '2026-12-01T12:00:16.4Z  FAIL  tests/int/b.test.ts > saves the claim',
      '  ✘  18 [chromium] › tests/e2e/c.test.ts:12:1 › League › keeps the roster (11.9s)',
      '  ✘  19 [chromium] › tests/e2e/c.test.ts:12:1 › League › keeps the roster (retry #1) (25.3s)',
      '  ✓  20 [chromium] › tests/e2e/d.test.ts:4:1 › passes (2.1s)',
    ].join('\n');
    expect(failedTests(log)).toEqual([
      'tests/unit/a.test.ts › Executor waits for the child',
      'tests/int/b.test.ts › saves the claim',
      'tests/e2e/c.test.ts › League keeps the roster',
    ]);
  });

  it('counts each flake once per run and flags repeat test flakes', () => {
    const rows = tally(
      [
        {
          job: 'Browser tests',
          step: 'Browser tests',
          tests: ['t.ts › x', 't.ts › x'],
          branch: 'a',
        },
        { job: 'Browser tests', step: 'Browser tests', tests: ['t.ts › x'], branch: 'b' },
        { job: 'ETL', step: 'Install', tests: [], branch: 'a' },
        { job: 'ETL', step: 'Install', tests: [], branch: 'c' },
        { job: 'Unit', step: 'Unit tests', tests: ['q.ts › y'], branch: 'd' },
      ],
      new Set(['q.ts › y'])
    );
    expect(rows.map((row) => [row.key, row.runs, row.test, row.quarantined])).toEqual([
      ['ETL / Install', 2, false, false],
      ['t.ts › x', 2, true, false],
      ['q.ts › y', 1, true, true],
    ]);
    const markdown = toMarkdown(rows, { days: 7, runs: 5, since: '2026-11-27' });
    expect(markdown).toContain('| 2 | `t.ts › x` | test | a, b | quarantine candidate |');
    expect(markdown).toContain('| 2 | `ETL / Install` | job step | a, c |  |');
    expect(markdown).toContain('already quarantined');
  });

  it('says so when nothing flaked', () => {
    expect(toMarkdown([], { days: 7, runs: 0, since: '2026-11-27' })).toContain(
      'No CI run failed and then passed on a rerun'
    );
  });
});
