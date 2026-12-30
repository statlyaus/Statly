const assert = require('node:assert/strict');
const test = require('node:test');

const {
  completePlayerStatRows,
  computeCanonicalRowChecksum,
  postedMatchUids,
  resolveFootywireClub,
} = require('../dist/statsIngest');
const { ingestPlayerStatRows } = require('../dist/processFootywireData');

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

test('a fetch of named matches may be empty only when none of them is posted', () => {
  const requested = ['2026-R5-ADE-GWS', '2026-R5-GEE-HAW'];
  const end = (rows, notPosted) => ({ end_of_stats: rows, not_posted: notPosted });

  assert.deepEqual(postedMatchUids([end(0, requested)], requested), []);
  assert.deepEqual(completePlayerStatRows([end(0, requested)], []), []);
  assert.deepEqual(postedMatchUids([sampleRawRow, end(1, ['2026-R5-GEE-HAW'])], requested), [
    '2026-R5-ADE-GWS',
  ]);

  assert.throws(() => completePlayerStatRows([end(0, [])], requested), /no player rows/);
  assert.throws(() => postedMatchUids([{ end_of_stats: 0 }], requested), /did not say which/);
  assert.throws(
    () => postedMatchUids([end(0, ['2026-R9-SYD-RIC'])], requested),
    /did not say which/
  );
});

test('writes nothing unless the rows are full sides in exactly the posted matches', async () => {
  const writes = [];
  const store = {
    readRoundFixture: async () => [
      { match_uid: '2026-R5-ADE-GWS', home_team: 'Adelaide', away_team: 'GWS', status: 'final' },
      {
        match_uid: '2026-R5-GEE-HAW',
        home_team: 'Geelong',
        away_team: 'Hawthorn',
        status: 'final',
      },
    ],
    upsertStats: async (rows) => {
      writes.push(rows.map((row) => row.matchUid));
      return { staged: rows.length, written: rows.length, skippedUnchanged: 0 };
    },
  };
  const side = (team, opposition, players = 22) =>
    Array.from({ length: players }, (_, n) => ({
      ...sampleRawRow,
      metres_gained: 300,
      clearances: 3,
      team,
      opposition,
      player_name: `${team} ${n}`,
    }));
  const adelaide = side('Adelaide', 'GWS');
  const gws = side('GWS', 'Adelaide');
  const ingest = (rows, matchUids) => ingestPlayerStatRows(rows, { store, matchUids });

  const both = ['2026-R5-ADE-GWS', '2026-R5-GEE-HAW'];
  await assert.rejects(
    ingest([...adelaide, ...gws], both),
    /2026-R5-GEE-HAW are incomplete: no pl/
  );
  await assert.rejects(
    ingest([...adelaide, ...gws], ['2026-R5-GEE-HAW']),
    /unrequested 2026-R5-ADE/
  );
  // A page posted with one side, or part of one, would otherwise count as fetched.
  await assert.rejects(ingest(adelaide, ['2026-R5-ADE-GWS']), /incomplete: ADE 22$/);
  await assert.rejects(
    ingest([...adelaide, ...gws.slice(1)], ['2026-R5-ADE-GWS']),
    /incomplete: ADE 22, GWS 21/
  );
  assert.deepEqual(writes, []);

  await ingest([...adelaide, ...gws], ['2026-R5-ADE-GWS']);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].length, 44);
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
