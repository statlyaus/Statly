import { describe as group, expect, it } from 'vitest';

import { describe, worktreesByBranch } from '../../Scripts/ci/pr-status.mjs';

const pr = (overrides: Record<string, unknown> = {}) => ({
  isDraft: false,
  autoMerge: true,
  mergeStateStatus: 'CLEAN',
  checks: 'SUCCESS',
  ...overrides,
});

group('pr-status', () => {
  it('names what each pull request waits on, worst first', () => {
    expect(describe(pr({ isDraft: true, checks: 'FAILURE' }))).toBe('draft');
    expect(describe(pr({ mergeStateStatus: 'DIRTY', checks: 'FAILURE' }))).toBe(
      'conflicts with main'
    );
    expect(describe(pr({ mergeStateStatus: 'BEHIND', checks: 'FAILURE' }))).toBe('CI failed');
    expect(describe(pr({ mergeStateStatus: 'BEHIND' }))).toBe('behind main, auto-merge on');
    expect(describe(pr({ mergeStateStatus: 'BEHIND', autoMerge: false }))).toBe(
      'behind main: update the branch'
    );
    expect(describe(pr({ mergeStateStatus: 'UNKNOWN' }))).toBe(
      'GitHub is still checking mergeability: run again'
    );
    expect(describe(pr({ checks: null }))).toBe('no CI yet');
    expect(describe(pr({ checks: 'PENDING', mergeStateStatus: 'BLOCKED' }))).toBe('CI running');
    expect(describe(pr({ mergeStateStatus: 'BLOCKED' }))).toBe(
      'blocked: a review or required check'
    );
    expect(describe(pr())).toBe('green, merging');
    expect(describe(pr({ autoMerge: false }))).toBe('green: needs a merge');
  });

  it('maps branches to worktree folders and skips detached ones', () => {
    const porcelain = [
      'worktree /repo',
      'HEAD abc',
      'branch refs/heads/main',
      '',
      'worktree /repo/.claude/worktrees/story-rail',
      'HEAD def',
      'branch refs/heads/fix/story-rail',
      '',
      'worktree /repo/.claude/worktrees/loose',
      'HEAD 123',
      'detached',
    ].join('\n');
    expect([...worktreesByBranch(porcelain)]).toEqual([
      ['main', 'repo'],
      ['fix/story-rail', 'story-rail'],
    ]);
  });
});
