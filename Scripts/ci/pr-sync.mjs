#!/usr/bin/env node

// Post-merge local sync and cleanup for a squash-merge repository:
//   1. Fetches origin and prunes deleted remote-tracking branches.
//   2. Fast-forwards local main when safe (never discards uncommitted edits).
//   3. Removes clean worktrees and deletes local branches whose pull requests
//      have merged onto main (handling GitHub squash merges, which git branch -d
//      cannot detect on its own).
//   4. Reports dirty worktrees and unmerged worktree branches that still need
//      to be committed, opened as a pull request, or consciously discarded.
//
// Usage:
//   npm run -s pr:sync
//   npm run -s pr:sync -- --dry-run
//   npm run -s pr:sync -- --limit 300

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROTECTED_EXACT = new Set(['main', 'master']);
const PROTECTED_PREFIXES = ['local/', 'rescue/', 'release/'];
// Allow slight clock skew between local committer timestamps and GitHub's mergedAt.
const MERGED_AT_SKEW_MS = 120_000;
// Never treat a branch/worktree without a merged PR as stale if its commit is under 24h old.
const FRESH_ANCESTOR_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * Returns true for branches that automated cleanup must never delete.
 * @param {string} branch
 */
export function isProtectedBranch(branch) {
  if (!branch || PROTECTED_EXACT.has(branch)) return true;
  return PROTECTED_PREFIXES.some((prefix) => branch.startsWith(prefix));
}

/**
 * Parse `git worktree list --porcelain` into structured worktree entries.
 * @param {string} porcelain
 * @returns {Array<{ path: string, head: string, branch: string | null, detached: boolean }>}
 */
export function parseWorktreesPorcelain(porcelain) {
  const worktrees = [];
  let current = null;

  for (const rawLine of porcelain.split('\n')) {
    const line = rawLine.trimEnd();
    if (!line) {
      if (current) {
        worktrees.push(current);
        current = null;
      }
      continue;
    }
    if (line.startsWith('worktree ')) {
      if (current) worktrees.push(current);
      current = { path: line.slice(9), head: '', branch: null, detached: false };
    } else if (!current) {
      continue;
    } else if (line.startsWith('HEAD ')) {
      current.head = line.slice(5);
    } else if (line.startsWith('branch refs/heads/')) {
      current.branch = line.slice(18);
    } else if (line === 'detached') {
      current.detached = true;
    }
  }
  if (current) worktrees.push(current);
  return worktrees;
}

/**
 * Determine whether a local branch tip is safely covered by a merged PR or an old ancestor of
 * origin/main. Rejects protected names, open PRs, branches with new commits made after merge,
 * and freshly created branches sitting at origin/main with no merged PR (e.g. another session
 * that just branched off main and has not committed yet).
 *
 * @param {{
 *   name: string,
 *   head?: string,
 *   originMainHead?: string,
 *   committerUnixSeconds: number,
 *   isAncestorOfMain: boolean,
 *   openBranches: ReadonlySet<string>,
 *   mergedByBranch: ReadonlyMap<string, { number: number, mergedAtMs: number }>,
 *   nowMs?: number,
 *   requireMergedPrForWorktree?: boolean,
 * }} input
 * @returns {{ safe: boolean, reason: string, warning?: string }}
 */
export function evaluateBranchMergeSafety({
  name,
  head = '',
  originMainHead = '',
  committerUnixSeconds,
  isAncestorOfMain,
  openBranches,
  mergedByBranch,
  nowMs = Date.now(),
  requireMergedPrForWorktree = false,
}) {
  if (isProtectedBranch(name)) {
    return { safe: false, reason: 'protected branch' };
  }
  if (openBranches.has(name)) {
    return { safe: false, reason: 'open PR' };
  }
  const merged = mergedByBranch.get(name);
  const commitMs = committerUnixSeconds * 1000;
  if (merged) {
    if (merged.mergedAtMs > 0 && commitMs > merged.mergedAtMs + MERGED_AT_SKEW_MS) {
      return {
        safe: false,
        reason: 'local commits newer than merged PR',
        warning: `branch ${name} has commits newer than merged PR #${merged.number}`,
      };
    }
    return { safe: true, reason: `merged PR #${merged.number}` };
  }
  if (requireMergedPrForWorktree) {
    return { safe: false, reason: 'no merged PR found' };
  }
  if (isAncestorOfMain) {
    const isAtOriginMainTip = Boolean(head && originMainHead && head === originMainHead);
    const isFresh = commitMs > 0 && nowMs - commitMs < FRESH_ANCESTOR_GRACE_MS;
    if (isAtOriginMainTip || isFresh) {
      return { safe: false, reason: 'fresh branch at origin/main with no merged PR' };
    }
    return { safe: true, reason: 'ancestor of origin/main' };
  }
  return { safe: false, reason: 'no merged PR found' };
}

/**
 * Classify secondary worktrees into removable, kept, and needing attention.
 *
 * @param {{
 *   worktrees: Array<{
 *     path: string,
 *     head: string,
 *     branch: string | null,
 *     detached: boolean,
 *     exists: boolean,
 *     dirtyCount: number,
 *     isAncestorOfMain: boolean,
 *     committerUnixSeconds: number,
 *   }>,
 *   primaryPath: string,
 *   currentWorktreePath: string,
 *   originMainHead?: string,
 *   openBranches: ReadonlySet<string>,
 *   mergedByBranch: ReadonlyMap<string, { number: number, mergedAtMs: number }>,
 *   nowMs?: number,
 * }} input
 */
export function classifyWorktrees({
  worktrees,
  primaryPath,
  currentWorktreePath,
  originMainHead = '',
  openBranches,
  mergedByBranch,
  nowMs = Date.now(),
}) {
  const primary = resolve(primaryPath);
  const current = resolve(currentWorktreePath);
  const removable = [];
  const attention = [];
  const keptCheckedOutBranches = new Set(['main']);

  for (const wt of worktrees) {
    const resolvedPath = resolve(wt.path);
    const isPrimary = resolvedPath === primary;
    const isCurrent = resolvedPath === current;

    if (isPrimary) {
      if (wt.branch) keptCheckedOutBranches.add(wt.branch);
      continue;
    }

    if (!wt.exists) {
      continue;
    }

    if (wt.dirtyCount > 0) {
      if (wt.branch) keptCheckedOutBranches.add(wt.branch);
      const label = wt.branch ?? '(detached)';
      attention.push(
        `dirty worktree (${wt.dirtyCount} uncommitted ${wt.dirtyCount === 1 ? 'file' : 'files'}): ${label}  [${wt.path}]`
      );
      continue;
    }

    if (isCurrent) {
      if (wt.branch) keptCheckedOutBranches.add(wt.branch);
      continue;
    }

    if (wt.branch) {
      const verdict = evaluateBranchMergeSafety({
        name: wt.branch,
        head: wt.head,
        originMainHead,
        committerUnixSeconds: wt.committerUnixSeconds,
        isAncestorOfMain: wt.isAncestorOfMain,
        openBranches,
        mergedByBranch,
        nowMs,
        requireMergedPrForWorktree: true,
      });
      if (verdict.safe) {
        removable.push({ path: wt.path, branch: wt.branch, reason: verdict.reason });
      } else {
        keptCheckedOutBranches.add(wt.branch);
        if (verdict.warning) {
          attention.push(`${verdict.warning}  [${wt.path}]`);
        } else if (
          !openBranches.has(wt.branch) &&
          !isProtectedBranch(wt.branch) &&
          !wt.isAncestorOfMain
        ) {
          attention.push(`unmerged worktree with no open PR: ${wt.branch}  [${wt.path}]`);
        }
      }
      continue;
    }

    const isAgentWorktree = resolvedPath.includes('/.claude/worktrees/');
    const commitMs = wt.committerUnixSeconds * 1000;
    const isFreshDetached =
      (originMainHead && wt.head === originMainHead) ||
      (commitMs > 0 && nowMs - commitMs < FRESH_ANCESTOR_GRACE_MS);
    if (wt.detached && isAgentWorktree && wt.isAncestorOfMain && !isFreshDetached) {
      removable.push({
        path: wt.path,
        branch: null,
        reason: 'clean detached agent worktree on origin/main',
      });
    }
  }

  return { removable, attention, keptCheckedOutBranches };
}

/**
 * Classify local branches for safe deletion after removable worktrees are cleared.
 *
 * @param {{
 *   branches: Array<{ name: string, head?: string, committerUnixSeconds: number, isAncestorOfMain: boolean }>,
 *   keptCheckedOutBranches: ReadonlySet<string>,
 *   originMainHead?: string,
 *   openBranches: ReadonlySet<string>,
 *   mergedByBranch: ReadonlyMap<string, { number: number, mergedAtMs: number }>,
 *   nowMs?: number,
 * }} input
 */
export function classifyBranches({
  branches,
  keptCheckedOutBranches,
  originMainHead = '',
  openBranches,
  mergedByBranch,
  nowMs = Date.now(),
}) {
  const deletable = [];
  const warnings = [];

  for (const branch of branches) {
    if (keptCheckedOutBranches.has(branch.name)) continue;
    const verdict = evaluateBranchMergeSafety({
      name: branch.name,
      head: branch.head,
      originMainHead,
      committerUnixSeconds: branch.committerUnixSeconds,
      isAncestorOfMain: branch.isAncestorOfMain,
      openBranches,
      mergedByBranch,
      nowMs,
    });
    if (verdict.safe) {
      deletable.push({ name: branch.name, reason: verdict.reason });
    } else if (verdict.warning) {
      warnings.push(verdict.warning);
    }
  }

  return { deletable, warnings };
}

/**
 * Parse CLI arguments for `pr-sync.mjs`.
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  let dryRun = false;
  let limit = 250;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run' || arg === '-n') {
      dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--limit') {
      const parsed = Number.parseInt(argv[i + 1] ?? '', 10);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 500) {
        throw new Error('--limit must be an integer between 1 and 500');
      }
      limit = parsed;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { dryRun, limit, help };
}

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim();
    throw new Error(`${cmd} ${args.join(' ')}: ${detail}`);
  }
  return result.stdout.trim();
}

function runStatus(cmd, args, cwd) {
  return spawnSync(cmd, args, { cwd, encoding: 'utf8' });
}

function loadPullRequestState(repo, limit) {
  try {
    const mergedRaw = run('gh', [
      'pr',
      'list',
      '--repo',
      repo,
      '--state',
      'merged',
      '--limit',
      String(limit),
      '--json',
      'number,headRefName,mergedAt',
    ]);
    const openRaw = run('gh', [
      'pr',
      'list',
      '--repo',
      repo,
      '--state',
      'open',
      '--limit',
      '200',
      '--json',
      'headRefName',
    ]);
    const mergedByBranch = new Map();
    for (const pr of JSON.parse(mergedRaw)) {
      const mergedAtMs = pr.mergedAt ? Date.parse(pr.mergedAt) : 0;
      const existing = mergedByBranch.get(pr.headRefName);
      if (!existing || mergedAtMs > existing.mergedAtMs) {
        mergedByBranch.set(pr.headRefName, { number: pr.number, mergedAtMs });
      }
    }
    const openBranches = new Set(JSON.parse(openRaw).map((pr) => pr.headRefName));
    return { mergedByBranch, openBranches };
  } catch {
    // Fallback to REST if GitHub GraphQL rate limit is exhausted.
    const pages = Math.min(Math.ceil(limit / 100), 5);
    const mergedByBranch = new Map();
    for (let page = 1; page <= pages; page += 1) {
      const closedRaw = run('gh', [
        'api',
        `repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`,
      ]);
      const items = JSON.parse(closedRaw);
      if (items.length === 0) break;
      for (const pr of items) {
        if (!pr.merged_at || !pr.head?.ref) continue;
        const mergedAtMs = Date.parse(pr.merged_at);
        const existing = mergedByBranch.get(pr.head.ref);
        if (!existing || mergedAtMs > existing.mergedAtMs) {
          mergedByBranch.set(pr.head.ref, { number: pr.number, mergedAtMs });
        }
      }
    }
    const openRaw = run('gh', ['api', `repos/${repo}/pulls?state=open&per_page=100`]);
    const openBranches = new Set(
      JSON.parse(openRaw)
        .map((pr) => pr.head?.ref)
        .filter(Boolean)
    );
    return { mergedByBranch, openBranches };
  }
}

function fastForwardMain(primaryPath, worktrees, dryRun) {
  const mainWorktree = worktrees.find((wt) => wt.branch === 'main');
  const mainHead = run('git', ['rev-parse', 'main'], primaryPath);
  const originHead = run('git', ['rev-parse', 'origin/main'], primaryPath);

  if (mainHead === originHead) {
    return 'main is already up to date with origin/main.';
  }

  const canFastForward =
    runStatus('git', ['merge-base', '--is-ancestor', mainHead, originHead], primaryPath).status ===
    0;
  if (!canFastForward) {
    return 'main has local commits not on origin/main (skipped fast-forward).';
  }

  const behindCount = run(
    'git',
    ['rev-list', '--count', `${mainHead}..${originHead}`],
    primaryPath
  );
  if (dryRun) {
    return `would fast-forward main by ${behindCount} ${behindCount === '1' ? 'commit' : 'commits'} to ${originHead.slice(0, 9)}.`;
  }

  if (mainWorktree) {
    const merge = runStatus('git', ['merge', '--ff-only', 'origin/main'], mainWorktree.path);
    if (merge.status !== 0) {
      return `main is ${behindCount} commits behind origin/main, but uncommitted edits in ${mainWorktree.path} blocked fast-forward.`;
    }
  } else {
    run('git', ['fetch', 'origin', 'main:main'], primaryPath);
  }
  return `fast-forwarded main by ${behindCount} ${behindCount === '1' ? 'commit' : 'commits'} to ${originHead.slice(0, 9)}.`;
}

function main() {
  const { dryRun, limit, help } = parseArgs(process.argv.slice(2));
  if (help) {
    console.log('Usage: npm run -s pr:sync -- [--dry-run|-n] [--limit N]');
    return;
  }

  const repo = process.env.GITHUB_REPOSITORY ?? 'statlyaus/Statly';
  const currentWorktreePath = run('git', ['rev-parse', '--show-toplevel']);
  const rawWorktrees = parseWorktreesPorcelain(run('git', ['worktree', 'list', '--porcelain']));
  const primaryPath = rawWorktrees[0]?.path ?? currentWorktreePath;

  if (!dryRun) {
    run('git', ['fetch', 'origin', '--prune'], primaryPath);
  }

  const mainMessage = fastForwardMain(primaryPath, rawWorktrees, dryRun);
  const originMainHead = run('git', ['rev-parse', 'origin/main'], primaryPath);
  const { mergedByBranch, openBranches } = loadPullRequestState(repo, limit);

  const enrichedWorktrees = rawWorktrees.map((wt) => {
    const exists = existsSync(wt.path);
    if (!exists) {
      return {
        ...wt,
        exists: false,
        dirtyCount: 0,
        isAncestorOfMain: false,
        committerUnixSeconds: 0,
      };
    }
    const statusOut = run('git', ['status', '--porcelain'], wt.path);
    const dirtyCount = statusOut ? statusOut.split('\n').length : 0;
    const isAncestorOfMain =
      wt.head !== '' &&
      runStatus('git', ['merge-base', '--is-ancestor', wt.head, 'origin/main'], primaryPath)
        .status === 0;
    const committerUnixSeconds = wt.head
      ? Number.parseInt(run('git', ['show', '-s', '--format=%ct', wt.head], primaryPath), 10) || 0
      : 0;
    return { ...wt, exists: true, dirtyCount, isAncestorOfMain, committerUnixSeconds };
  });

  const { removable, attention, keptCheckedOutBranches } = classifyWorktrees({
    worktrees: enrichedWorktrees,
    primaryPath,
    currentWorktreePath,
    originMainHead,
    openBranches,
    mergedByBranch,
  });

  const refsOut = run(
    'git',
    [
      'for-each-ref',
      // cspell:ignore objectname committerdate
      '--format=%(refname:short)|%(objectname)|%(committerdate:unix)',
      'refs/heads/',
    ],
    primaryPath
  );
  const localBranches = refsOut
    ? refsOut.split('\n').map((line) => {
        const [name, sha, ts] = line.split('|');
        const isAncestorOfMain =
          runStatus('git', ['merge-base', '--is-ancestor', sha, 'origin/main'], primaryPath)
            .status === 0;
        return {
          name,
          head: sha,
          committerUnixSeconds: Number.parseInt(ts, 10) || 0,
          isAncestorOfMain,
        };
      })
    : [];

  const { deletable, warnings } = classifyBranches({
    branches: localBranches,
    keptCheckedOutBranches,
    originMainHead,
    openBranches,
    mergedByBranch,
  });

  if (!dryRun) {
    for (const wt of removable) {
      run('git', ['worktree', 'remove', wt.path], primaryPath);
    }
    run('git', ['worktree', 'prune'], primaryPath);
    for (let i = 0; i < deletable.length; i += 50) {
      const batch = deletable.slice(i, i + 50).map((b) => b.name);
      run('git', ['branch', '-D', ...batch], primaryPath);
    }
  }

  const verb = dryRun ? 'Would remove' : 'Removed';
  const branchVerb = dryRun ? 'Would delete' : 'Deleted';
  console.log(mainMessage);
  console.log(
    `${verb} ${removable.length} merged ${removable.length === 1 ? 'worktree' : 'worktrees'}.`
  );
  for (const wt of removable) {
    console.log(`  - ${basename(wt.path)} (${wt.branch ?? 'detached'}: ${wt.reason})`);
  }
  console.log(
    `${branchVerb} ${deletable.length} merged local ${deletable.length === 1 ? 'branch' : 'branches'}.`
  );
  for (const branch of deletable.slice(0, 20)) {
    console.log(`  - ${branch.name} (${branch.reason})`);
  }
  if (deletable.length > 20) {
    console.log(`  ... and ${deletable.length - 20} more.`);
  }

  const allAttention = [...attention, ...warnings];
  if (allAttention.length > 0) {
    console.log(`\nNeeds attention (${allAttention.length}):`);
    for (const item of allAttention) {
      console.log(`  ! ${item}`);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
