import { describe, expect, it } from 'vitest';

import {
  hasCiRun,
  loadPullRequests,
  requiredChecksState,
  stalledPullRequests,
} from '../../Scripts/ci/dispatch-missing-ci.mjs';

const NOW = Date.parse('2026-11-07T00:11:00Z');

const pr = (overrides: Record<string, unknown> = {}) => ({
  number: 1,
  createdAt: '2026-11-01T00:00:00Z',
  isDraft: false,
  autoMerge: true,
  sameRepository: true,
  mergeStateStatus: 'BLOCKED',
  hasCi: false,
  headRefName: 'feat/one',
  headCommittedAt: '2026-11-07T00:00:00Z',
  ...overrides,
});

describe('stalledPullRequests', () => {
  it('dispatches CI for an auto-merge pull request whose head has had no CI run for ten minutes', () => {
    expect(stalledPullRequests([pr({ number: 8 })], NOW)).toEqual([
      { number: 8, headRefName: 'feat/one' },
    ]);
  });

  it('treats a BEHIND pull request like any other, since it can merge once its checks pass', () => {
    expect(stalledPullRequests([pr({ number: 8, mergeStateStatus: 'BEHIND' })], NOW)).toEqual([
      { number: 8, headRefName: 'feat/one' },
    ]);
  });

  it('lists every stalled pull request, oldest first', () => {
    const stalled = stalledPullRequests(
      [
        pr({ number: 3, createdAt: '2026-11-03T00:00:00Z', headRefName: 'feat/three' }),
        pr({ number: 2, createdAt: '2026-11-02T00:00:00Z', headRefName: 'feat/two' }),
      ],
      NOW
    );
    expect(stalled.map((item: { number: number }) => item.number)).toEqual([2, 3]);
  });

  it('waits for a fresh push whose checks have not registered yet', () => {
    const fresh = pr({ headCommittedAt: '2026-11-07T00:09:00Z' });
    expect(stalledPullRequests([fresh], NOW)).toEqual([]);
  });

  it('leaves a pull request that already has a CI run', () => {
    expect(stalledPullRequests([pr({ hasCi: true })], NOW)).toEqual([]);
  });

  it('skips draft, fork, manual, conflicting and not-yet-computed pull requests', () => {
    const skipped = [
      pr({ number: 3, isDraft: true }),
      pr({ number: 4, sameRepository: false }),
      pr({ number: 5, autoMerge: false }),
      pr({ number: 6, mergeStateStatus: 'DIRTY' }),
      pr({ number: 7, mergeStateStatus: 'UNKNOWN' }),
    ];
    expect(stalledPullRequests(skipped, NOW)).toEqual([]);
  });
});

describe('hasCiRun', () => {
  const ciJob = { checkSuite: { workflowRun: { workflow: { name: 'CI' } } } };

  it('is true once any CI job has reported on the commit', () => {
    expect(hasCiRun([{}, ciJob])).toBe(true);
  });

  it('ignores checks from other workflows and apps', () => {
    expect(hasCiRun([])).toBe(false);
    expect(hasCiRun([{ checkSuite: { workflowRun: { workflow: { name: 'CodeQL' } } } }, {}])).toBe(
      false
    );
  });
});

describe('loadPullRequests', () => {
  const node = (number: number) => ({
    number,
    createdAt: '2026-11-01T00:00:00Z',
    isDraft: false,
    isCrossRepository: false,
    mergeStateStatus: 'BLOCKED',
    headRefName: `feat/${number}`,
    autoMergeRequest: { enabledAt: '2026-11-01T00:00:00Z' },
    commits: { nodes: [] },
  });
  const page = (numbers: number[], endCursor: string | null) => ({
    stdout: JSON.stringify({
      data: {
        repository: {
          pullRequests: {
            pageInfo: { hasNextPage: endCursor !== null, endCursor },
            nodes: numbers.map(node),
          },
        },
      },
    }),
  });

  // One query for 50 pull requests with their check runs timed out (HTTP 502/504), so it reads
  // them a small page at a time.
  it('reads every page of open pull requests', () => {
    const calls: string[][] = [];
    const pages = [page([1, 2], 'cursor-1'), page([3], null)];
    const prs = loadPullRequests('owner/name', (args: string[]) => {
      calls.push(args);
      return pages[calls.length - 1];
    });

    expect(prs.map((item: { number: number }) => item.number)).toEqual([1, 2, 3]);
    expect(calls).toHaveLength(2);
    expect(calls[0]).not.toContain('after=cursor-1');
    expect(calls[1]).toContain('after=cursor-1');
  });
});

const check = (name: string, conclusion: string | null = 'SUCCESS', status = 'COMPLETED') => ({
  name,
  status,
  conclusion,
  startedAt: '2026-11-08T00:00:00Z',
});
const ciJob = (name: string, conclusion: string | null = 'SUCCESS', status = 'COMPLETED') => ({
  ...check(name, conclusion, status),
  checkSuite: { workflowRun: { workflow: { name: 'CI' } } },
});
const status = (context: string, state: string) => ({ context, state });

describe('requiredChecksState', () => {
  it('reads no CI job as null, so the dispatch grace applies', () => {
    expect(requiredChecksState([])).toBeNull();
    expect(requiredChecksState([check('GitGuardian Security Checks')])).toBeNull();
  });

  it('counts only CI Gate and GitGuardian, not DeepSource or CodeFactor', () => {
    expect(
      requiredChecksState([
        ciJob('CI Gate'),
        check('GitGuardian Security Checks'),
        status('DeepSource: JavaScript', 'FAILURE'),
        check('CodeFactor', 'FAILURE'),
      ])
    ).toBe('SUCCESS');
  });

  it('is PENDING while CI jobs run and CI Gate has not reported', () => {
    expect(
      requiredChecksState([ciJob('Lint', 'FAILURE'), check('GitGuardian Security Checks')])
    ).toBe('PENDING');
    expect(
      requiredChecksState([
        ciJob('CI Gate'),
        check('GitGuardian Security Checks', null, 'IN_PROGRESS'),
      ])
    ).toBe('PENDING');
  });

  it('is FAILURE when a required check failed or never reported', () => {
    expect(
      requiredChecksState([ciJob('CI Gate'), check('GitGuardian Security Checks', 'FAILURE')])
    ).toBe('FAILURE');
    expect(requiredChecksState([ciJob('CI Gate')])).toBe('FAILURE');
  });

  it('judges a re-run required check by its latest run', () => {
    const rerun = { ...ciJob('CI Gate'), startedAt: '2026-11-08T01:00:00Z' };
    expect(
      requiredChecksState([
        ciJob('CI Gate', 'FAILURE'),
        rerun,
        check('GitGuardian Security Checks'),
      ])
    ).toBe('SUCCESS');
  });
});
