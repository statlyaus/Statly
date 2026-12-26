#!/usr/bin/env node

// Rewrites the measured file durations that split the unit, outcomes and browser tests across CI
// shards (tests/testUtils/{unit,outcomes,e2e}FileDurations.json) from a green CI run's log:
//   gh run view <run-id> --repo statlyaus/Statly --log | node Scripts/dev/shard-durations.mjs

import { readFileSync, writeFileSync } from 'node:fs';

// Vitest's per-file line. A file whose tests were all skipped has no duration and costs nothing:
//   ✓  outcomes-postgres-integration  tests/outcomes-integration/x.test.ts (8 tests) 3859ms
const VITEST_FILE =
  /[✓✗×↓]\s+(outcomes-postgres-integration|unit|unit-dom)\s+(\S+\.(?:test|spec)\.\w+)\s+\([^)]*\)(?:\s+(\d+(?:\.\d+)?)(ms|s)\b)?/;
// Playwright's per-test line, summed per project and file. The passing attempt only, so a retry does
// not count twice:
//   ✓  12 [chromium] › tests/e2e/x.test.ts:8:5 › title (1.2m)
const PLAYWRIGHT_TEST =
  /✓\s+\d+\s+\[([^\]]+)\]\s+›\s+tests\/e2e\/(\S+?):\d+:\d+\s+›\s.*\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;

// The unit suite has about 1,300 files, so its list keeps only the ones that matter to the split.
const UNIT_MINIMUM_SECONDS = 5;

const SECONDS = { ms: 1 / 1000, s: 1, m: 60 };
const unit = {};
const outcomes = {};
const e2e = {};

const log = readFileSync(0, 'utf8').replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
for (const line of log.split('\n')) {
  // The worker lifecycle has its own job, and the browser shards exclude its tests.
  if (line.startsWith('Draft worker E2E')) continue;
  const file = VITEST_FILE.exec(line);
  if (file) {
    const [, project, name, value, scale] = file;
    const seconds = value ? Number(value) * SECONDS[scale] : 0;
    if (project === 'outcomes-postgres-integration') outcomes[name] = seconds;
    else if (seconds >= UNIT_MINIMUM_SECONDS) unit[name] = seconds;
  }
  const test = PLAYWRIGHT_TEST.exec(line);
  if (test) {
    const key = `${test[1]}/${test[2]}`;
    e2e[key] = (e2e[key] ?? 0) + Number(test[3]) * SECONDS[test[4]];
  }
}

let wrote = false;
for (const [name, seconds] of Object.entries({ unit, outcomes, e2e })) {
  const files = Object.keys(seconds).sort();
  if (files.length === 0) continue;
  const path = `tests/testUtils/${name}FileDurations.json`;
  const rounded = Object.fromEntries(files.map((file) => [file, Math.round(seconds[file])]));
  writeFileSync(path, `${JSON.stringify(rounded, null, 2)}\n`);
  console.log(`Wrote ${files.length} file durations to ${path}.`);
  wrote = true;
}
if (!wrote) {
  console.error('No unit, outcomes or browser test durations found in the log.');
  process.exit(1);
}
