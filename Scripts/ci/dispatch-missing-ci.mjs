#!/usr/bin/env node

// Dispatches CI where GitHub started none. Two cases:
//
// - an open auto-merge pull request whose head commit has had no CI run for ten minutes;
// - a main tip with no CI run. A merge that GITHUB_TOKEN enabled (Dependabot auto-merge) does not
//   trigger push workflows on main, so nothing else would check it.
//
// It never updates a branch. The Main ruleset stopped requiring branches to be up to date with
// main on 2026-12-04, so a BEHIND pull request merges once its checks pass. See "Missing CI runs"
// in docs/development/delivery.md.
//
//   GH_TOKEN=... GITHUB_REPOSITORY=owner/name node Scripts/ci/dispatch-missing-ci.mjs

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NO_CHECKS_GRACE_MS = 10 * 60 * 1000;
const RUNNING = new Set(['PENDING', 'EXPECTED']);
// The Main ruleset's required checks. CodeQL also reports on every pull request
// but is informational, so GitHub's overall rollup can read FAILURE while the ruleset is satisfied.
const CI_GATE = 'CI Gate';
export const REQUIRED_CHECKS = [CI_GATE, 'GitGuardian Security Checks'];
const PASSED = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);

/**
 * The head commit's required checks, from its rollup contexts (CheckRun nodes with
 * `name status conclusion startedAt` and the CI workflow name; StatusContext nodes with
 * `context state`). Only the required checks count. Null when no CI job has reported; PENDING until
 * CI Gate and every other required check finish; FAILURE when a required check failed or never
 * reported; otherwise SUCCESS.
 */
export function requiredChecksState(contexts) {
  if (!hasCiRun(contexts)) return null;

  const latest = new Map();
  for (const check of contexts) {
    const name = check.name ?? check.context;
    if (!REQUIRED_CHECKS.includes(name)) continue;
    const seen = latest.get(name);
    if (!seen || (check.startedAt ?? '') > (seen.startedAt ?? '')) latest.set(name, check);
  }
  const outcome = (check) => {
    if (!check) return 'MISSING';
    if (check.state !== undefined) return PASSED.has(check.state) ? 'SUCCESS' : check.state;
    if (check.status !== 'COMPLETED') return 'PENDING';
    return PASSED.has(check.conclusion) ? 'SUCCESS' : 'FAILURE';
  };
  const outcomes = REQUIRED_CHECKS.map((name) => outcome(latest.get(name)));

  if (outcomes.some((state) => state === 'FAILURE' || state === 'ERROR')) return 'FAILURE';
  // CI Gate appears only once every CI job has finished; until then the run is still going.
  if (outcome(latest.get(CI_GATE)) === 'MISSING' || outcomes.some((state) => RUNNING.has(state)))
    return 'PENDING';
  return outcomes.every((state) => state === 'SUCCESS') ? 'SUCCESS' : 'FAILURE';
}

// DIRTY needs a person to resolve conflicts; UNKNOWN means GitHub has not worked the state out yet.
const SKIPPED_MERGE_STATES = new Set(['DIRTY', 'UNKNOWN']);

/**
 * True when any check on the commit came from the CI workflow. Takes the head commit's rollup
 * contexts (CheckRun nodes carry their workflow name; StatusContext nodes never come from CI).
 */
export function hasCiRun(contexts) {
  return contexts.some((check) => check.checkSuite?.workflowRun?.workflow?.name === 'CI');
}

/**
 * The auto-merge pull requests whose head has had no CI run for ten minutes, oldest first. A
 * BEHIND pull request counts like any other: it can merge once its checks pass.
 */
export function stalledPullRequests(prs, now = Date.now()) {
  return prs
    .filter((pr) => !pr.isDraft && pr.autoMerge && pr.sameRepository)
    .filter((pr) => !SKIPPED_MERGE_STATES.has(pr.mergeStateStatus))
    .filter((pr) => !pr.hasCi && now - Date.parse(pr.headCommittedAt) >= NO_CHECKS_GRACE_MS)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .map((pr) => ({ number: pr.number, headRefName: pr.headRefName }));
}

function gh(args) {
  const result = spawnSync('gh', args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`gh ${args.join(' ')} failed: ${result.stderr.trim()}`);
  return { stdout: result.stdout.trim() };
}

// One query for 50 pull requests with their check runs timed out (HTTP 502/504), so pull requests
// are read a small page at a time.
const PAGE_SIZE = 10;
const QUERY = `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, baseRefName: "main", first: ${PAGE_SIZE}, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number createdAt isDraft isCrossRepository mergeStateStatus headRefName
        autoMergeRequest { enabledAt }
        commits(last: 1) { nodes { commit {
          committedDate
          statusCheckRollup { contexts(first: 100) { nodes {
            ... on CheckRun {
              name status conclusion startedAt
              checkSuite { workflowRun { workflow { name } } }
            }
            ... on StatusContext { context state }
          } } }
        } } }
      }
    }
  }
}`;

/**
 * @param {string} repo
 * @param {(args: string[]) => { stdout: string }} [run]
 */
export function loadPullRequests(repo, run = gh) {
  const [owner, name] = repo.split('/');
  const nodes = [];
  let after = null;
  do {
    const args = ['api', 'graphql', '-f', `query=${QUERY}`, '-F', `owner=${owner}`];
    args.push('-F', `name=${name}`);
    if (after) args.push('-f', `after=${after}`);
    const page = JSON.parse(run(args).stdout).data.repository.pullRequests;
    nodes.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return nodes.map((node) => {
    const commit = node.commits.nodes[0]?.commit;
    const contexts = commit?.statusCheckRollup?.contexts.nodes ?? [];
    return {
      number: node.number,
      createdAt: node.createdAt,
      isDraft: node.isDraft,
      autoMerge: node.autoMergeRequest !== null,
      sameRepository: !node.isCrossRepository,
      mergeStateStatus: node.mergeStateStatus,
      hasCi: hasCiRun(contexts),
      // Read by Scripts/ci/pr-status.mjs.
      checks: requiredChecksState(contexts),
      headRefName: node.headRefName,
      headCommittedAt: commit?.committedDate,
    };
  });
}

function dispatchCi(repo, ref) {
  gh(['workflow', 'run', 'ci.yml', '--repo', repo, '--ref', ref]);
  console.log(`Dispatched CI on ${ref}.`);
}

function verifyMain(repo, now) {
  const [sha, committedAt] = gh([
    'api',
    `repos/${repo}/commits/main`,
    '--jq',
    '.sha + " " + .commit.committer.date',
  ]).stdout.split(' ');
  if (now - Date.parse(committedAt) < NO_CHECKS_GRACE_MS) return;
  const runs = gh([
    'api',
    `repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&per_page=1`,
    '--jq',
    '.total_count',
  ]);
  if (runs.stdout === '0') {
    console.log(`main ${sha} has no CI run.`);
    dispatchCi(repo, 'main');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('GITHUB_REPOSITORY is required.');
  const now = Date.now();
  const stalled = stalledPullRequests(loadPullRequests(repo), now);
  console.log(`Pull requests with no CI run: ${JSON.stringify(stalled)}`);
  for (const pr of stalled) dispatchCi(repo, pr.headRefName);
  verifyMain(repo, now);
}
