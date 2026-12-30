const assert = require('node:assert/strict');
const test = require('node:test');

const { fixtureMayChange } = require('../dist/fixtureRefresh');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const NOW = Date.parse('2026-05-22T10:00:00.000Z');

/** One game that started this long ago (negative: starts this far ahead), last refreshed 20 minutes ago. */
const mayChange = (startedAgoMs, status, refreshedAgoMs = 20 * MINUTE) =>
  fixtureMayChange({
    matches: [{ status, start_time_utc: new Date(NOW - startedAgoMs).toISOString() }],
    now: NOW,
    lastRefreshAt: NOW - refreshedAgoMs,
    refreshMs: 15 * MINUTE,
  });

test('the fixture is refreshed often only when a game is about to change', () => {
  for (const [name, startedAgoMs, status, expected] of [
    ['starts in 16 minutes', -16 * MINUTE, 'scheduled', false],
    ['starts in 15 minutes', -15 * MINUTE, 'scheduled', true],
    ['started since the last refresh', 5 * MINUTE, 'scheduled', true],
    ['first hour of play', HOUR, 'in_progress', false],
    ['may have finished', 2 * HOUR, 'in_progress', true],
    ['finished, nothing posted yet', 12 * HOUR, 'in_progress', true],
    ['never posted (called off)', 13 * HOUR, 'in_progress', false],
    ['posted', 3 * HOUR, 'final', false],
    ['no longer listed by Footywire', 3 * HOUR, 'scheduled', false],
  ]) {
    assert.equal(mayChange(startedAgoMs, status), expected, name);
  }
});

test('a game that started before the last refresh is already marked', () => {
  assert.equal(mayChange(20 * MINUTE, 'in_progress', 20 * MINUTE), false);
  assert.equal(mayChange(20 * MINUTE, 'scheduled', 21 * MINUTE), true);
});

test('no games near means nothing can change', () => {
  assert.equal(
    fixtureMayChange({ matches: [], now: NOW, lastRefreshAt: 0, refreshMs: 15 * MINUTE }),
    false
  );
});
