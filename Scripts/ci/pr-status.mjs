#!/usr/bin/env node

// Every open pull request on one screen: where it stands, what it waits on, and the local worktree
// that holds its branch, if any. It answers "where are we?" without a round of gh calls per pull
// request (2026-12-04: about 30 such questions across recent sessions). Read-only.
// It judges CI by the ruleset's required checks only, see requiredChecksState in Scripts/ci/dispatch-missing-ci.mjs.
//
//   npm run -s pr:status

import { spawnSync } from 'node:child_process';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPullRequests } from './dispatch-missing-ci.mjs';

/** What a pull request is waiting on, in a few words. */
export function describe(pr) {
  if (pr.isDraft) return 'draft';
  if (pr.mergeStateStatus === 'DIRTY') return 'conflicts with main';
  if (pr.checks === 'FAILURE') return 'CI failed';
  // GitHub answers UNKNOWN on the first query after main moves; it may be behind or conflicting.
  if (pr.mergeStateStatus === 'UNKNOWN') return 'GitHub is still checking mergeability: run again';
  if (pr.mergeStateStatus === 'BEHIND')
    return pr.autoMerge ? 'behind main, auto-merge on' : 'behind main: update the branch';
  if (pr.checks === null) return 'no CI yet';
  if (pr.checks === 'PENDING') return 'CI running';
  if (pr.mergeStateStatus === 'BLOCKED') return 'blocked: a review or required check';
  return pr.autoMerge ? 'green, merging' : 'green: needs a merge';
}

/** Branch name → worktree folder name, from `git worktree list --porcelain`. */
export function worktreesByBranch(porcelain) {
  const map = new Map();
  let path = '';
  for (const line of porcelain.split('\n')) {
    if (line.startsWith('worktree ')) path = line.slice(9);
    if (line.startsWith('branch refs/heads/')) map.set(line.slice(18), basename(path));
  }
  return map;
}

function run(cmd, args) {
  const result = spawnSync(cmd, args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${result.stderr.trim()}`);
  return { stdout: result.stdout.trim() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repo = process.env.GITHUB_REPOSITORY ?? 'statlyaus/Statly';
  const prs = loadPullRequests(repo, (args) => run('gh', args));
  const titles = new Map(
    JSON.parse(
      run('gh', ['pr', 'list', '--repo', repo, '--limit', '200', '--json', 'number,title']).stdout
    ).map((pr) => [pr.number, pr.title])
  );
  const worktrees = worktreesByBranch(
    spawnSync('git', ['worktree', 'list', '--porcelain'], { encoding: 'utf8' }).stdout ?? ''
  );
  if (prs.length === 0) console.log('No open pull requests.');
  for (const pr of prs.sort((a, b) => a.number - b.number)) {
    const title = titles.get(pr.number) ?? '';
    const where = worktrees.has(pr.headRefName)
      ? `  [worktree ${worktrees.get(pr.headRefName)}]`
      : '';
    console.log(`#${pr.number}  ${describe(pr)}  ${title.slice(0, 70)}${where}`);
  }
}
