const assert = require('node:assert/strict');
const test = require('node:test');

const { runFetchPipeline } = require('../dist/fetchPipeline');
const { dueStatsMatches, recordStatsAttempt } = require('../dist/statsRefresh');

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-05-22T12:00:00.000Z');

const match = (matchUid, startedHoursAgo, overrides = {}) => ({
  matchUid,
  roundNumber: 11,
  homeTeam: 'Geelong',
  awayTeam: 'Hawthorn',
  startsAt: new Date(NOW - startedHoursAgo * HOUR),
  status: 'final',
  hasStats: false,
  ...overrides,
});
const noAttempts = () => ({ nextAttemptAt: new Map(), failed: new Set() });
const due = (matches, { now = NOW, attempts = noAttempts(), recheck = false } = {}) =>
  dueStatsMatches({ matches, now, attempts, recheck }).map((entry) => entry.matchUid);

test('reads finished matches without stats, newest first, however old', () => {
  assert.deepEqual(
    due([match('old', 24 * 40), match('new', 3), match('stored', 3, { hasStats: true })]),
    ['new', 'old']
  );
});

test('looks up a game still in progress only once it is overdue', () => {
  const playing = (hours) => match(`${hours}h`, hours, { status: 'in_progress' });
  assert.deepEqual(due([playing(1), playing(3.9), playing(4)]), ['4h']);
});

test('re-reads stored matches from the day after, in the last run only, after the missing ones', () => {
  const matches = [
    match('today', 6, { hasStats: true }),
    match('yesterday', 24, { hasStats: true }),
    match('missing', 48),
  ];
  assert.deepEqual(due(matches), ['missing']);
  assert.deepEqual(due(matches, { recheck: true }), ['missing', 'yesterday']);
});

test('waits 10 minutes after an attempt, and re-reads a stored match once a run', () => {
  const attempts = noAttempts();
  const matches = [match('missing', 3), match('stored', 24, { hasStats: true })];
  recordStatsAttempt(attempts, matches, { now: NOW, failed: false });
  assert.deepEqual(due(matches, { attempts, recheck: true, now: NOW + 9 * 60_000 }), []);
  assert.deepEqual(due(matches, { attempts, recheck: true, now: NOW + 10 * 60_000 }), ['missing']);
});

test('fetches a failed match alone, after the ones not tried yet', () => {
  const attempts = noAttempts();
  const failed = [match('a', 3), match('b', 4)];
  recordStatsAttempt(attempts, failed, { now: NOW, failed: true });
  const later = NOW + 10 * 60_000;
  assert.deepEqual(due([...failed, match('c', 5)], { attempts, now: later }), ['c']);
  assert.deepEqual(due(failed, { attempts, now: later }), ['a']);

  recordStatsAttempt(attempts, [failed[0]], { now: later, failed: false });
  assert.deepEqual([...attempts.failed], ['b']);
});

test('bounds one pass to 20 matches', () => {
  const backlog = Array.from({ length: 30 }, (_, n) => match(`m${n}`, n + 3));
  assert.equal(due(backlog).length, 20);
});

test('an empty request never falls back to fetching the whole season', async () => {
  await assert.rejects(
    runFetchPipeline({ season: 2026, matches: [] }),
    /No matches were requested/
  );
});
