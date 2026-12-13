import { describe, expect, it } from 'vitest';

import {
  classifyBranches,
  classifyWorktrees,
  evaluateBranchMergeSafety,
  isProtectedBranch,
  parseArgs,
  parseWorktreesPorcelain,
} from '../../Scripts/ci/pr-sync.mjs';

const MERGED_AT = Date.parse('2026-12-13T08:00:00Z');
const NOW_MS = Date.parse('2026-12-13T10:00:00Z');
const OLD_COMMIT = Math.floor(Date.parse('2026-12-10T08:00:00Z') / 1000);
const BEFORE_MERGE = Math.floor(Date.parse('2026-12-13T07:50:00Z') / 1000);
const AFTER_MERGE = Math.floor(Date.parse('2026-12-13T08:15:00Z') / 1000);

describe('pr-sync', () => {
  it('protects main, master, and reserved local/rescue/release prefixes', () => {
    expect(isProtectedBranch('main')).toBe(true);
    expect(isProtectedBranch('master')).toBe(true);
    expect(isProtectedBranch('local/pr4-wip')).toBe(true);
    expect(isProtectedBranch('rescue/local-main-divergence')).toBe(true);
    expect(isProtectedBranch('release/2026-12')).toBe(true);
    expect(isProtectedBranch('feat/mention-notifications')).toBe(false);
    expect(isProtectedBranch('fix/hig-lockups')).toBe(false);
  });

  it('parses git worktree list --porcelain output', () => {
    const porcelain = [
      'worktree /repo',
      'HEAD 1111111',
      'branch refs/heads/main',
      '',
      'worktree /repo/.claude/worktrees/hig-lockups',
      'HEAD 2222222',
      'branch refs/heads/fix/hig-lockups',
      '',
      'worktree /repo/.claude/worktrees/audit',
      'HEAD 3333333',
      'detached',
    ].join('\n');

    expect(parseWorktreesPorcelain(porcelain)).toEqual([
      { path: '/repo', head: '1111111', branch: 'main', detached: false },
      {
        path: '/repo/.claude/worktrees/hig-lockups',
        head: '2222222',
        branch: 'fix/hig-lockups',
        detached: false,
      },
      { path: '/repo/.claude/worktrees/audit', head: '3333333', branch: null, detached: true },
    ]);
  });

  it('guards squash-merged branches against open PRs and post-merge local commits', () => {
    const mergedByBranch = new Map([
      ['fix/squash-merged', { number: 1835, mergedAtMs: MERGED_AT }],
      ['fix/reused-branch', { number: 1800, mergedAtMs: MERGED_AT }],
    ]);
    const openBranches = new Set(['fix/still-open']);

    expect(
      evaluateBranchMergeSafety({
        name: 'fix/squash-merged',
        committerUnixSeconds: BEFORE_MERGE,
        isAncestorOfMain: false,
        openBranches,
        mergedByBranch,
      })
    ).toEqual({ safe: true, reason: 'merged PR #1835' });

    expect(
      evaluateBranchMergeSafety({
        name: 'fix/reused-branch',
        committerUnixSeconds: AFTER_MERGE,
        isAncestorOfMain: false,
        openBranches,
        mergedByBranch,
      })
    ).toMatchObject({
      safe: false,
      reason: 'local commits newer than merged PR',
      warning: expect.stringContaining('#1800'),
    });

    expect(
      evaluateBranchMergeSafety({
        name: 'fix/still-open',
        committerUnixSeconds: BEFORE_MERGE,
        isAncestorOfMain: true,
        openBranches,
        mergedByBranch,
        nowMs: NOW_MS,
      })
    ).toEqual({ safe: false, reason: 'open PR' });

    // A freshly created branch sitting at origin/main with no merged PR must not be removed.
    expect(
      evaluateBranchMergeSafety({
        name: 'feat/just-started',
        head: 'main-tip',
        originMainHead: 'main-tip',
        committerUnixSeconds: BEFORE_MERGE,
        isAncestorOfMain: true,
        openBranches,
        mergedByBranch,
        nowMs: NOW_MS,
      })
    ).toEqual({ safe: false, reason: 'fresh branch at origin/main with no merged PR' });
  });

  it('removes only clean merged worktrees and flags dirty or unmerged ones', () => {
    const mergedByBranch = new Map([
      ['fix/hig-lockups', { number: 1830, mergedAtMs: MERGED_AT }],
      ['fix/dirty-merged', { number: 1831, mergedAtMs: MERGED_AT }],
    ]);
    const openBranches = new Set(['feat/open-pr']);

    const result = classifyWorktrees({
      primaryPath: '/repo',
      currentWorktreePath: '/repo',
      originMainHead: 'main-tip',
      openBranches,
      mergedByBranch,
      nowMs: NOW_MS,
      worktrees: [
        {
          path: '/repo',
          head: 'main-tip',
          branch: 'main',
          detached: false,
          exists: true,
          dirtyCount: 2,
          isAncestorOfMain: true,
          committerUnixSeconds: BEFORE_MERGE,
        },
        {
          path: '/repo/.claude/worktrees/hig-lockups',
          head: 'bbb',
          branch: 'fix/hig-lockups',
          detached: false,
          exists: true,
          dirtyCount: 0,
          isAncestorOfMain: false,
          committerUnixSeconds: BEFORE_MERGE,
        },
        {
          path: '/repo/.claude/worktrees/just-started',
          head: 'main-tip',
          branch: 'feat/fresh-session-branch',
          detached: false,
          exists: true,
          dirtyCount: 0,
          isAncestorOfMain: true,
          committerUnixSeconds: BEFORE_MERGE,
        },
        {
          path: '/repo/.claude/worktrees/dirty-merged',
          head: 'ccc',
          branch: 'fix/dirty-merged',
          detached: false,
          exists: true,
          dirtyCount: 3,
          isAncestorOfMain: false,
          committerUnixSeconds: BEFORE_MERGE,
        },
        {
          path: '/repo/.claude/worktrees/member-notices',
          head: 'ddd',
          branch: 'feat/mention-notifications',
          detached: false,
          exists: true,
          dirtyCount: 0,
          isAncestorOfMain: false,
          committerUnixSeconds: AFTER_MERGE,
        },
        {
          path: '/repo/.claude/worktrees/open-pr',
          head: 'eee',
          branch: 'feat/open-pr',
          detached: false,
          exists: true,
          dirtyCount: 0,
          isAncestorOfMain: false,
          committerUnixSeconds: AFTER_MERGE,
        },
        {
          path: '/repo/.claude/worktrees/audit',
          head: 'fff',
          branch: null,
          detached: true,
          exists: true,
          dirtyCount: 0,
          isAncestorOfMain: true,
          committerUnixSeconds: OLD_COMMIT,
        },
        {
          path: '/external/statly-grading',
          head: 'ggg',
          branch: null,
          detached: true,
          exists: true,
          dirtyCount: 0,
          isAncestorOfMain: true,
          committerUnixSeconds: OLD_COMMIT,
        },
      ],
    });

    expect(result.removable).toEqual([
      {
        path: '/repo/.claude/worktrees/hig-lockups',
        branch: 'fix/hig-lockups',
        reason: 'merged PR #1830',
      },
      {
        path: '/repo/.claude/worktrees/audit',
        branch: null,
        reason: 'clean detached agent worktree on origin/main',
      },
    ]);
    expect(result.keptCheckedOutBranches).toEqual(
      new Set([
        'main',
        'feat/fresh-session-branch',
        'fix/dirty-merged',
        'feat/mention-notifications',
        'feat/open-pr',
      ])
    );
    expect(result.attention).toEqual([
      'dirty worktree (3 uncommitted files): fix/dirty-merged  [/repo/.claude/worktrees/dirty-merged]',
      'unmerged worktree with no open PR: feat/mention-notifications  [/repo/.claude/worktrees/member-notices]',
    ]);
  });

  it('deletes merged local branches while skipping kept worktree branches and protected names', () => {
    const mergedByBranch = new Map([
      ['fix/hig-lockups', { number: 1830, mergedAtMs: MERGED_AT }],
      ['fix/reused', { number: 1801, mergedAtMs: MERGED_AT }],
    ]);

    const result = classifyBranches({
      keptCheckedOutBranches: new Set(['main', 'fix/still-checked-out']),
      originMainHead: 'main-tip',
      openBranches: new Set(),
      mergedByBranch,
      nowMs: NOW_MS,
      branches: [
        {
          name: 'main',
          head: 'main-tip',
          committerUnixSeconds: BEFORE_MERGE,
          isAncestorOfMain: true,
        },
        {
          name: 'fix/still-checked-out',
          head: 'old-1',
          committerUnixSeconds: OLD_COMMIT,
          isAncestorOfMain: true,
        },
        {
          name: 'fix/hig-lockups',
          head: 'sha-1',
          committerUnixSeconds: BEFORE_MERGE,
          isAncestorOfMain: false,
        },
        {
          name: 'fix/ff-merged',
          head: 'old-2',
          committerUnixSeconds: OLD_COMMIT,
          isAncestorOfMain: true,
        },
        {
          name: 'feat/fresh-branch',
          head: 'main-tip',
          committerUnixSeconds: BEFORE_MERGE,
          isAncestorOfMain: true,
        },
        {
          name: 'local/secrets',
          head: 'old-3',
          committerUnixSeconds: OLD_COMMIT,
          isAncestorOfMain: true,
        },
        {
          name: 'fix/reused',
          head: 'sha-2',
          committerUnixSeconds: AFTER_MERGE,
          isAncestorOfMain: false,
        },
      ],
    });

    expect(result.deletable).toEqual([
      { name: 'fix/hig-lockups', reason: 'merged PR #1830' },
      { name: 'fix/ff-merged', reason: 'ancestor of origin/main' },
    ]);
    expect(result.warnings).toEqual(['branch fix/reused has commits newer than merged PR #1801']);
  });

  it('parses CLI flags and rejects invalid limits', () => {
    expect(parseArgs([])).toEqual({ dryRun: false, limit: 250, help: false });
    expect(parseArgs(['--dry-run', '--limit', '100'])).toEqual({
      dryRun: true,
      limit: 100,
      help: false,
    });
    expect(() => parseArgs(['--limit', '0'])).toThrow(/between 1 and 500/);
    expect(() => parseArgs(['--bogus'])).toThrow(/Unknown argument/);
  });
});
