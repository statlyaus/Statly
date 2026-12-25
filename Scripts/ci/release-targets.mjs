#!/usr/bin/env node

// Decides which fantasy workloads a merge releases. deploy-fantasy-gcp.yml runs this on a push.
//
// The live-chat server and the draft worker run straight from src, so the files that matter are the
// ones their entry points import. A hand-written path list missed most of them, and a chat fix merged
// on 2026-12-25 stayed off the live server. esbuild reads the real list from the code each time.
//
// GitHub cancels a waiting release when a newer one arrives, so the comparison starts at the last
// release that finished. Comparing with the previous commit loses the cancelled one's changes.

import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKFLOW = 'deploy-fantasy-gcp.yml';
const EVERY_IMAGE =
  /^(prisma\/|Dockerfile$|package\.json$|package-lock\.json$|tsconfig(\.app|\.base)?\.json$)/;
const WEB = /^(src\/|config\/|next\.config\.)/;
const ETL = /^etl\//;
const ENTRY_POINTS = {
  socket: 'src/server/socketioServer.ts',
  worker: 'src/server/workers/enhancedDraftWorker.ts',
};

/** Every repository file an entry point imports, itself included. */
export function importedFiles(entryPoint) {
  const { devDependencies } = JSON.parse(readFileSync('package.json', 'utf8'));
  const out = mkdtempSync(join(tmpdir(), 'release-targets-'));
  try {
    execFileSync(
      'npx',
      [
        '--yes',
        `esbuild@${devDependencies.esbuild}`,
        entryPoint,
        '--bundle',
        '--platform=node',
        '--format=esm',
        '--packages=external',
        '--log-level=error',
        `--outfile=${join(out, 'bundle.js')}`,
        `--metafile=${join(out, 'meta.json')}`,
      ],
      { stdio: ['ignore', 'ignore', 'inherit'] }
    );
    return new Set(Object.keys(JSON.parse(readFileSync(join(out, 'meta.json'), 'utf8')).inputs));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/** Which workloads the changed files belong to. */
export function releaseTargets(changed, filesOf = importedFiles) {
  const everyImage = changed.some((file) => EVERY_IMAGE.test(file));
  const runs = (entryPoint) => {
    if (everyImage) return true;
    const files = filesOf(entryPoint);
    return changed.some((file) => files.has(file));
  };
  return {
    web: everyImage || changed.some((file) => WEB.test(file)),
    socket: runs(ENTRY_POINTS.socket),
    worker: runs(ENTRY_POINTS.worker),
    etl: changed.some((file) => ETL.test(file)),
  };
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

/** The commit of the last release that finished, or the previous commit when there is none. */
function lastReleased() {
  const sha = execFileSync(
    'gh',
    [
      ...['run', 'list', `--workflow=${WORKFLOW}`, '--branch=main', '--event=push'],
      ...['--status=success', '--limit=1', '--json=headSha', '--jq=.[0].headSha // ""'],
    ],
    { encoding: 'utf8' }
  ).trim();
  if (!sha) return 'HEAD~1';
  // Re-running an old release: everything up to a newer one is already live.
  const older = git('merge-base', sha, 'HEAD') === sha && sha !== git('rev-parse', 'HEAD');
  return older ? sha : 'HEAD~1';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const from = lastReleased();
  const changed = git('diff', '--name-only', '--no-renames', from, 'HEAD')
    .split('\n')
    .filter(Boolean);
  const targets = releaseTargets(changed);
  console.log(`Changed since ${from}:\n${changed.join('\n')}\n`, targets);
  const lines = Object.entries(targets).map(([name, release]) => `${name}=${release}\n`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines.join(''));
}
