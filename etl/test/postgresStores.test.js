const assert = require('node:assert/strict');
const test = require('node:test');

const { pgFixtureStore } = require('../dist/fixtureStore');
const { ingestResultRows } = require('../dist/resultIngest');
const { pgResultStore } = require('../dist/resultStore');
const { pgStatsStore } = require('../dist/statsStore');

function createMockPool(queryHandler) {
  const calls = [];
  let released = 0;

  const client = {
    async query(sql, params) {
      calls.push({ sql: sql.trim(), params });
      if (queryHandler) {
        return queryHandler(sql.trim(), params, calls);
      }
      return { rows: [] };
    },
    release() {
      released += 1;
    },
  };

  let connectCount = 0;
  const pool = {
    async connect() {
      connectCount += 1;
      return client;
    },
    async query(sql, params) {
      calls.push({ sql: sql.trim(), params });
      return { rows: [] };
    },
  };

  return {
    pool,
    calls,
    get connectCount() {
      return connectCount;
    },
    get released() {
      return released;
    },
  };
}

function sampleFixture(overrides = {}) {
  return {
    match_uid: '2026-R1-CAR-COL',
    season: 2026,
    round_number: 1,
    round: 1,
    home_team: 'Carlton',
    away_team: 'Collingwood',
    venue: 'MCG',
    start_time_utc: '2026-03-19T08:30:00.000Z',
    status: 'scheduled',
    confirmed_bye_teams: [],
    data_source: 'footywire_fitzroy',
    ...overrides,
  };
}

function sampleStat(overrides = {}) {
  return {
    matchUid: '2026-R1-CAR-COL',
    footywirePlayerUid: 'ply_patrick_cripps',
    season: 2026,
    roundNumber: 1,
    team: 'Carlton',
    teamAbbr: 'CAR',
    opposition: 'Collingwood',
    oppositionAbbr: 'COL',
    playerName: 'Patrick Cripps',
    stats: { kicks: 14, handballs: 16, disposals: 30, goals: 2, behinds: 1 },
    rawRow: {
      season: 2026,
      round: 1,
      team: 'Carlton',
      opposition: 'Collingwood',
      player_name: 'Patrick Cripps',
      disposals: 30,
    },
    disposals: 30,
    togPct: 84.5,
    sourceChecksum: 'chk-1',
    dataSource: 'footywire_fitzroy',
    ...overrides,
  };
}

test('pgFixtureStore.write returns early without connecting on empty input', async () => {
  const mock = createMockPool();
  const store = pgFixtureStore(mock.pool);

  await store.write([]);

  assert.equal(mock.connectCount, 0);
  assert.equal(mock.calls.length, 0);
});

test('pgFixtureStore.write batches multiple fixtures into one UNNEST upsert and deduplicates keys', async () => {
  const mock = createMockPool();
  const store = pgFixtureStore(mock.pool);

  await store.write([
    sampleFixture({ match_uid: '2026-R1-CAR-COL', status: 'scheduled' }),
    sampleFixture({ match_uid: '2026-R1-GEE-HAW', home_team: 'Geelong', away_team: 'Hawthorn' }),
    sampleFixture({ match_uid: '2026-R1-CAR-COL', status: 'in_progress' }),
  ]);

  assert.equal(mock.connectCount, 1);
  assert.equal(mock.released, 1);

  const insertCalls = mock.calls.filter((call) => call.sql.startsWith('INSERT INTO "AflMatch"'));
  assert.equal(insertCalls.length, 1);
  assert.match(insertCalls[0].sql, /FROM unnest\(/);

  const [matchUids, , , , , , , statuses] = insertCalls[0].params;
  assert.deepEqual(matchUids, ['2026-R1-CAR-COL', '2026-R1-GEE-HAW']);
  assert.deepEqual(statuses, ['in_progress', 'scheduled']);

  assert.equal(mock.calls[0].sql, 'BEGIN');
  assert.match(mock.calls[1].sql, /pg_advisory_xact_lock/);
  assert.deepEqual(mock.calls[1].params, [1293, 2026]);
  assert.equal(mock.calls[mock.calls.length - 1].sql, 'COMMIT');
});

test('pgFixtureStore.write chunks batches larger than 500 rows and rolls back on failure', async () => {
  const mock = createMockPool();
  const store = pgFixtureStore(mock.pool);
  const fixtures = Array.from({ length: 505 }, (_, index) =>
    sampleFixture({ match_uid: `2026-R1-M${index}` })
  );

  await store.write(fixtures);

  const insertCalls = mock.calls.filter((call) => call.sql.startsWith('INSERT INTO "AflMatch"'));
  assert.equal(insertCalls.length, 2);
  assert.equal(insertCalls[0].params[0].length, 500);
  assert.equal(insertCalls[1].params[0].length, 5);

  const failingMock = createMockPool((sql) => {
    if (sql.startsWith('INSERT INTO "AflMatch"')) {
      throw new Error('simulated write error');
    }
    return { rows: [] };
  });
  await assert.rejects(
    () => pgFixtureStore(failingMock.pool).write([sampleFixture()]),
    /simulated write error/
  );
  assert.equal(failingMock.released, 1);
  assert.equal(
    failingMock.calls.some((call) => call.sql === 'ROLLBACK'),
    true
  );
});

test('pgStatsStore.upsertStats batches changed rows with UNNEST, skips unchanged, and links verified identities', async () => {
  const mock = createMockPool((sql) => {
    if (sql.includes('FROM "PlayerMatchStat"')) {
      return {
        rows: [
          {
            matchUid: '2026-R1-CAR-COL',
            footywirePlayerUid: 'ply_patrick_cripps',
            sourceChecksum: 'chk-1',
            playerId: 'player-cripps',
          },
          {
            matchUid: '2026-R1-CAR-COL',
            footywirePlayerUid: 'ply_sam_walsh',
            sourceChecksum: 'chk-walsh',
            playerId: null,
          },
        ],
      };
    }
    if (sql.includes('FROM "PlayerExternalIdentity"')) {
      return {
        rows: [
          { externalId: 'ply_patrick_cripps', playerId: 'player-cripps' },
          { externalId: 'ply_sam_walsh', playerId: 'player-walsh' },
        ],
      };
    }
    return { rows: [] };
  });

  const store = pgStatsStore(mock.pool);
  const summary = await store.upsertStats([
    // Unchanged checksum and unchanged playerId -> skipped
    sampleStat({ footywirePlayerUid: 'ply_patrick_cripps', sourceChecksum: 'chk-1' }),
    // Same checksum, newly verified playerId -> written
    sampleStat({
      footywirePlayerUid: 'ply_sam_walsh',
      playerName: 'Sam Walsh',
      sourceChecksum: 'chk-walsh',
    }),
    // Duplicate key in the same batch -> last-write-wins, unverified playerId stays null
    sampleStat({
      footywirePlayerUid: 'ply_nick_daicos',
      playerName: 'Nick Daicos',
      sourceChecksum: 'chk-old',
    }),
    sampleStat({
      footywirePlayerUid: 'ply_nick_daicos',
      playerName: 'Nick Daicos',
      sourceChecksum: 'chk-new',
      disposals: 34,
    }),
  ]);

  assert.deepEqual(summary, { staged: 4, written: 2, skippedUnchanged: 1 });
  assert.equal(mock.released, 1);

  const insertCalls = mock.calls.filter((call) =>
    call.sql.startsWith('INSERT INTO "PlayerMatchStat"')
  );
  assert.equal(insertCalls.length, 1);
  assert.match(insertCalls[0].sql, /FROM unnest\(/);

  const params = insertCalls[0].params;
  assert.deepEqual(params[2], ['ply_sam_walsh', 'ply_nick_daicos']);
  assert.deepEqual(params[3], ['player-walsh', null]);
  assert.deepEqual(params[13], [30, 34]);
  assert.deepEqual(params[15], ['chk-walsh', 'chk-new']);
});

test('pgStatsStore.upsertStats skips INSERT when all rows are unchanged and rolls back on error', async () => {
  const unchangedMock = createMockPool((sql) => {
    if (sql.includes('FROM "PlayerMatchStat"')) {
      return {
        rows: [
          {
            matchUid: '2026-R1-CAR-COL',
            footywirePlayerUid: 'ply_patrick_cripps',
            sourceChecksum: 'chk-1',
            playerId: null,
          },
        ],
      };
    }
    return { rows: [] };
  });

  const summary = await pgStatsStore(unchangedMock.pool).upsertStats([sampleStat()]);
  assert.deepEqual(summary, { staged: 1, written: 0, skippedUnchanged: 1 });
  assert.equal(
    unchangedMock.calls.some((call) => call.sql.startsWith('INSERT INTO "PlayerMatchStat"')),
    false
  );
  assert.equal(unchangedMock.calls[unchangedMock.calls.length - 1].sql, 'COMMIT');

  const failingMock = createMockPool((sql) => {
    if (sql.startsWith('INSERT INTO "PlayerMatchStat"')) {
      throw new Error('simulated stats insert failure');
    }
    return { rows: [] };
  });

  await assert.rejects(
    () => pgStatsStore(failingMock.pool).upsertStats([sampleStat()]),
    /simulated stats insert failure/
  );
  assert.equal(failingMock.released, 1);
  assert.equal(
    failingMock.calls.some((call) => call.sql === 'ROLLBACK'),
    true
  );
});

test('pgResultStore batches new result inserts into a single UNNEST statement', async () => {
  const mock = createMockPool();
  const store = pgResultStore(mock.pool);

  const summary = await ingestResultRows(
    [
      {
        season: 2026,
        match_id: '20001',
        round_label: 'Round 1',
        home_team: 'Carlton',
        away_team: 'Collingwood',
        home_points: 95,
        away_points: 88,
        date: '2026-03-19',
        last_home_and_away_round: 24,
      },
      {
        season: 2026,
        match_id: '20002',
        round_label: 'Round 1',
        home_team: 'Geelong',
        away_team: 'Hawthorn',
        home_points: 102,
        away_points: 77,
        date: '2026-03-20',
        last_home_and_away_round: 24,
      },
    ],
    {
      store,
      fetchedAt: new Date('2026-03-21T00:00:00.000Z'),
      newId: (() => {
        let index = 0;
        return () => `res-${++index}`;
      })(),
    }
  );

  assert.deepEqual(summary, { results: 2, inserted: 2, superseded: 0, unchanged: 0 });
  assert.equal(mock.released, 1);

  const insertCalls = mock.calls.filter((call) =>
    call.sql.startsWith('INSERT INTO "AflMatchResult"')
  );
  assert.equal(insertCalls.length, 1);
  assert.match(insertCalls[0].sql, /FROM unnest\(/);
  assert.deepEqual(insertCalls[0].params[0], ['res-1', 'res-2']);
  assert.deepEqual(insertCalls[0].params[3], ['20001', '20002']);
  assert.deepEqual(insertCalls[0].params[7], [95, 102]);
  assert.deepEqual(insertCalls[0].params[8], [88, 77]);
  assert.deepEqual(insertCalls[0].params[9], [7, 25]);
});
