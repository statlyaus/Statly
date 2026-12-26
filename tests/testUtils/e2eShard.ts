import { readdirSync } from 'node:fs';
import path from 'node:path';

import { medianSeconds, shardByDuration } from './durationShards';
import measuredSeconds from './e2eFileDurations.json' with { type: 'json' };

// WebKit's system packages take about 25 seconds to install, so CI installs them in one shard only.
const WEBKIT_SETUP_SECONDS = 25;

/**
 * Narrows each Playwright project to the files it runs in one CI shard (PLAYWRIGHT_SHARD, for
 * example "2/4"). Playwright's own --shard cuts the file list into runs with equal test counts,
 * which leaves the slowest files together. WebKit's files all go to the last shard. A project with
 * nothing in the shard is left out.
 */
export function browserShard<T extends { name: string; testMatch: RegExp }>(
  projects: readonly T[],
  shard: string,
  testDir = path.resolve(import.meta.dirname, '../e2e')
): (Omit<T, 'testMatch'> & { testMatch: string[] })[] {
  const [, index, count] = (/^([1-9]\d*)\/([1-9]\d*)$/.exec(shard) ?? []).map(Number);
  if (!index || index > count) throw new Error(`PLAYWRIGHT_SHARD="${shard}" must look like "1/4".`);

  const testFiles = readdirSync(testDir, { recursive: true, encoding: 'utf8' }).map((file) =>
    file.split(path.sep).join('/')
  );
  const units = projects.flatMap((project) =>
    testFiles.filter((file) => project.testMatch.test(file)).map((file) => ({ project, file }))
  );
  const mine = shardByDuration(
    units,
    ({ project, file }) => `${project.name}/${file}`,
    { measured: measuredSeconds, unmeasuredSeconds: medianSeconds(measuredSeconds) },
    count,
    {
      matches: ({ project }) => project.name.startsWith('webkit'),
      setupSeconds: WEBKIT_SETUP_SECONDS,
    }
  )[index - 1];
  // Playwright reads an empty project list as one default project that runs every file.
  if (mine.length === 0) throw new Error(`PLAYWRIGHT_SHARD="${shard}" has no test files.`);
  return projects
    .map((project) => ({
      ...project,
      testMatch: mine
        .filter((unit) => unit.project === project)
        .map(({ file }) => `**/tests/e2e/${file}`),
    }))
    .filter(({ testMatch }) => testMatch.length > 0);
}
