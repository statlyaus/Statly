import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { executeAflTradeOutcomesHarnessCommand } from '../../Scripts/dev/afl-trade-outcomes-command-executor';

const temporaryDirectories: string[] = [];

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'statly-command-executor-'));
  temporaryDirectories.push(directory);
  return directory;
}

async function waitForPid(path: string): Promise<number> {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    // The child's writeFileSync creates the file before its content lands, so an existing file can
    // still be empty.
    const content = await readFile(path, 'utf8').catch(() => '');
    if (/^[1-9]\d*$/.test(content)) return Number(content);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for a pid in ${path}`);
}

function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true }))
  );
});

describe('AFL trade outcomes command executor', () => {
  it('waits for an aborted child to close before rejecting', async () => {
    const directory = await createTemporaryDirectory();
    const pidPath = join(directory, 'pid');
    const controller = new AbortController();
    const execution = executeAflTradeOutcomesHarnessCommand({
      command: process.execPath,
      args: [
        '-e',
        [
          "const fs = require('node:fs');",
          // Register the handler before publishing the pid file. The parent polls for that file and may
          // abort as soon as it appears, and a SIGTERM arriving before this line takes the default
          // action: the child dies at once and the rejection lands inside the floor asserted below.
          "process.on('SIGTERM', () => setTimeout(() => process.exit(0), 250));",
          `fs.writeFileSync(${JSON.stringify(pidPath)}, String(process.pid));`,
          'setInterval(() => {}, 1_000);',
        ].join(''),
      ],
      workingDirectory: directory,
      environment: process.env,
      signal: controller.signal,
      output: 'pipe',
    });
    const rejection = expect(execution).rejects.toMatchObject({ name: 'AbortError' });

    const pid = await waitForPid(pidPath);
    const abortedAt = Date.now();
    controller.abort();

    await rejection;
    expect(Date.now() - abortedAt).toBeGreaterThanOrEqual(200);
    expect(processExists(pid)).toBe(false);
  });

  it('waits for an output-overflow child to close before rejecting', async () => {
    const directory = await createTemporaryDirectory();
    const pidPath = join(directory, 'pid');
    const execution = executeAflTradeOutcomesHarnessCommand({
      command: process.execPath,
      args: [
        '-e',
        [
          "const fs = require('node:fs');",
          `fs.writeFileSync(${JSON.stringify(pidPath)}, String(process.pid));`,
          "process.stdout.write(Buffer.alloc(1024 * 1024 + 1, 'x'));",
          'setInterval(() => {}, 1_000);',
        ].join(''),
      ],
      workingDirectory: directory,
      environment: process.env,
      output: 'pipe',
    });
    const rejection = expect(execution).rejects.toThrow('exceeded its output limit');

    const pid = await waitForPid(pidPath);

    await rejection;
    expect(processExists(pid)).toBe(false);
  });
});
