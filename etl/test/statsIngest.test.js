const assert = require('node:assert/strict');
const test = require('node:test');

const {
  completePlayerStatRows,
  computeCanonicalRowChecksum,
  resolveFootywireClub,
} = require('../dist/statsIngest');

const sampleRawRow = {
  season: 2026,
  round: 5,
  team: 'Adelaide Crows',
  opposition: 'GWS Giants',
  player_name: 'Matt Crouch',
  kicks: 10,
  handballs: 18,
  disposals: 28,
  goals: 0,
  tackles: 2,
  inside_50s: 4,
  intercepts: 0,
  contested_marks: 0,
  rebound_50s: 0,
  contested_possessions: 14,
  effective_disposals: 20,
  score_involvements: 4,
};

test('completePlayerStatRows accepts complete stream with matching end_of_stats sentinel', () => {
  const rows = completePlayerStatRows([sampleRawRow, { end_of_stats: 1 }]);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].player_name, 'Matt Crouch');
  assert.equal(rows[0].season, 2026);
  assert.equal(rows[0].round, 5);
});

test('completePlayerStatRows fails closed on missing sentinel, count mismatch, or empty stream', () => {
  assert.throws(
    () => completePlayerStatRows([sampleRawRow]),
    /ended without its end-of-stats line/
  );
  assert.throws(
    () => completePlayerStatRows([sampleRawRow, { end_of_stats: 2 }]),
    /has 1 rows, expected 2/
  );
  assert.throws(() => completePlayerStatRows([{ end_of_stats: 0 }]), /no player rows/);
  assert.throws(
    () => completePlayerStatRows([{ ...sampleRawRow, kicks: 'bad' }, { end_of_stats: 1 }]),
    /kicks must be a finite number/
  );
});

test('resolveFootywireClub resolves canonical clubs and aliases, and fails closed on unknown clubs', () => {
  assert.deepEqual(resolveFootywireClub('Adelaide Crows'), { name: 'Adelaide', abbr: 'ADE' });
  assert.deepEqual(resolveFootywireClub('Brisbane'), { name: 'Brisbane Lions', abbr: 'BRL' });
  assert.deepEqual(resolveFootywireClub('GWS Giants'), { name: 'GWS', abbr: 'GWS' });
  assert.deepEqual(resolveFootywireClub('Footscray'), {
    name: 'Western Bulldogs',
    abbr: 'WBD',
  });

  assert.throws(() => resolveFootywireClub('Tasmania Devils'), /Unknown Footywire club/);
  assert.throws(() => resolveFootywireClub(''), /missing a club name/);
});

test('computeCanonicalRowChecksum is stable across key order and ignores undefined values', () => {
  const a = computeCanonicalRowChecksum({
    season: 2026,
    round: 5,
    team: 'Adelaide',
    opposition: 'Geelong',
    player_name: 'Matt Crouch',
    kicks: 10,
    goals: undefined,
  });
  const b = computeCanonicalRowChecksum({
    player_name: 'Matt Crouch',
    kicks: 10,
    opposition: 'Geelong',
    team: 'Adelaide',
    round: 5,
    season: 2026,
  });

  assert.equal(a, b);
  assert.equal(a.length, 64);
});
