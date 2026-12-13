const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

const { resolveEtlRuntimePaths, resolveFetchPipelineTimeout } = require('../dist/fetchPipeline');
const { normalizePlayerRow } = require('../dist/normalizePlayerRow');

test('compiled ETL resolves the same assets from source and build directories', () => {
  const expected = {
    etlRoot: path.join(path.sep, 'workspace', 'etl'),
    fetcher: path.join(path.sep, 'workspace', 'etl', 'fetch_fw_round.R'),
    processor: path.join(path.sep, 'workspace', 'etl', 'dist', 'processFootywireData.js'),
  };

  assert.deepEqual(resolveEtlRuntimePaths(expected.etlRoot), expected);
  assert.deepEqual(resolveEtlRuntimePaths(path.join(expected.etlRoot, 'dist')), expected);
});

test('compiled ETL applies bounded live and unbounded backfill timeouts', () => {
  assert.equal(resolveFetchPipelineTimeout({ season: 2026 }), 300_000);
  assert.equal(resolveFetchPipelineTimeout({ season: 2026, backfillMode: true }), null);
  assert.equal(
    resolveFetchPipelineTimeout({ season: 2026, backfillMode: true, timeoutMs: 60_000 }),
    60_000
  );
  assert.equal(resolveFetchPipelineTimeout({ season: 2026, timeoutMs: 0 }), null);
});

test('compiled ETL rejects invalid timeout configuration before starting processes', () => {
  assert.throws(
    () => resolveFetchPipelineTimeout({ season: 2026, timeoutMs: -1 }),
    /non-negative finite number or null/
  );
  assert.throws(
    () => resolveFetchPipelineTimeout({ season: 2026, timeoutMs: Number.POSITIVE_INFINITY }),
    /non-negative finite number or null/
  );
});

test('compiled ETL normalizes required identity fields and supported numeric values', () => {
  const normalized = normalizePlayerRow({
    season: '2026',
    round: '7',
    team: 'Carlton',
    opposition: ' Richmond ',
    player_name: ' Test Player ',
    kicks: '14',
    disposals: '27',
    tog_pct: '81.5',
    goals: null,
    behinds: 0,
  });

  assert.deepEqual(
    {
      season: normalized.season,
      round: normalized.round,
      team: normalized.team,
      opposition: normalized.opposition,
      player_name: normalized.player_name,
      kicks: normalized.kicks,
      disposals: normalized.disposals,
      tog_pct: normalized.tog_pct,
      goals: normalized.goals,
      behinds: normalized.behinds,
    },
    {
      season: 2026,
      round: 7,
      team: 'Carlton',
      opposition: 'Richmond',
      player_name: 'Test Player',
      kicks: 14,
      disposals: 27,
      tog_pct: 81.5,
      goals: undefined,
      behinds: 0,
    }
  );
  assert.equal(Object.hasOwn(normalized, 'goals'), false);
  assert.equal(Object.hasOwn(normalized, 'behinds'), true);
});

test('compiled ETL rejects malformed player rows before persistence', () => {
  assert.throws(() => normalizePlayerRow(null), /Player row must be an object/);
  assert.throws(
    () => normalizePlayerRow({ season: '', round: 7, team: 'Carlton', player_name: 'Player' }),
    /season is required/
  );
  assert.throws(
    () =>
      normalizePlayerRow({
        season: 2026,
        round: 7,
        team: 'Carlton',
        player_name: 'Player',
        kicks: 'many',
      }),
    /kicks must be a finite number/
  );
});

test('compiled ETL keeps disposal efficiency as a percentage and drops it with no disposals', () => {
  const identity = { season: 2025, round: 5, team: 'Adelaide', player_name: 'Player' };
  assert.equal(
    normalizePlayerRow({ ...identity, disposals: 28, disposal_efficiency: '71.4' })
      .disposal_efficiency,
    71.4
  );

  // Footywire's DE for a player with no disposals is not a result; 0% would win LOW_WINS leagues.
  const noDisposals = normalizePlayerRow({ ...identity, disposals: 0, disposal_efficiency: 0 });
  assert.equal(Object.hasOwn(noDisposals, 'disposal_efficiency'), false);
  assert.equal(noDisposals.disposals, 0);

  assert.throws(
    () => normalizePlayerRow({ ...identity, disposals: 20, disposal_efficiency: 714 }),
    /disposal_efficiency must be a percentage from 0 to 100/
  );
});

const FETCHER = path.join(__dirname, '..', 'fetch_fw_round.R');
const FITZROY_FIXTURE = path.join(__dirname, 'fixtures', 'fitzroy-footywire-player-stats.csv');
const PRESET_STATS = [
  'goals',
  'tackles',
  'inside_50s',
  'intercepts',
  'contested_marks',
  'rebound_50s',
  'contested_possessions',
  'effective_disposals',
  'score_involvements',
];

// Sources the fetcher (which must not fetch when sourced) and maps rows recorded from fitzRoy's
// fetch_player_stats(source = "footywire"), with the column names exactly as fitzRoy returns them.
function exportFixtureRows({ round = 'NA_integer_', dropColumn, relabel } = {}) {
  const drop = dropColumn ? `fixture[[${JSON.stringify(dropColumn)}]] <- NULL;` : '';
  const rename = relabel
    ? `fixture$Round[fixture$Round == ${JSON.stringify(relabel[0])}] <- ${JSON.stringify(relabel[1])};`
    : '';
  const expression = [
    `source(${JSON.stringify(FETCHER)});`,
    `fixture <- read.csv(${JSON.stringify(FITZROY_FIXTURE)}, check.names = FALSE, stringsAsFactors = FALSE);`,
    drop,
    rename,
    `write.csv(footywire_export_rows(fixture, ${round}), stdout(), row.names = FALSE)`,
  ].join(' ');
  const result = spawnSync('Rscript', ['--vanilla', '-e', expression], { encoding: 'utf8' });
  if (result.error) throw result.error;
  return result;
}

function parseCsv(text) {
  const [header, ...lines] = text.trim().split('\n');
  const cells = (line) => line.split(',').map((cell) => cell.replace(/^"|"$/g, ''));
  const keys = cells(header);
  return lines.map((line) => Object.fromEntries(cells(line).map((value, i) => [keys[i], value])));
}

test('fetcher maps fitzRoy Footywire columns into rows the normalizer accepts', () => {
  const result = exportFixtureRows({ round: '5L' });
  assert.equal(result.status, 0, result.stderr);

  const rows = parseCsv(result.stdout).map(normalizePlayerRow);
  assert.deepEqual(
    rows.map((row) => [row.season, row.round, row.team, row.opposition, row.player_name]),
    [
      [2025, 5, 'Adelaide', 'Geelong', 'Matt Crouch'],
      [2025, 5, 'Adelaide', 'Geelong', 'Mitchell Hinge'],
    ]
  );
  for (const row of rows) {
    for (const stat of PRESET_STATS) {
      assert.equal(typeof row[stat], 'number', `${row.player_name} is missing ${stat}`);
    }
  }
  const [crouch] = rows;
  assert.deepEqual(
    Object.fromEntries(
      [...PRESET_STATS, 'kicks', 'handballs', 'disposals', 'disposal_efficiency', 'tog_pct'].map(
        (stat) => [stat, crouch[stat]]
      )
    ),
    {
      goals: 0,
      tackles: 2,
      inside_50s: 4,
      intercepts: 0,
      contested_marks: 0,
      rebound_50s: 0,
      contested_possessions: 14,
      effective_disposals: 20,
      score_involvements: 4,
      kicks: 10,
      handballs: 18,
      disposals: 28,
      disposal_efficiency: 71.4,
      tog_pct: 63,
    }
  );
});

test('fetcher without a requested round exports only the latest round, finals included', () => {
  const result = exportFixtureRows();
  assert.equal(result.status, 0, result.stderr);
  // The fixture's last home-and-away round is 5, so its Qualifying Final is round 6.
  assert.deepEqual(
    parseCsv(result.stdout).map((row) => [row.round, row.player_name]),
    [['6', 'Dylan Moore']]
  );
});

test('fetcher numbers finals on from the last home-and-away round, as the fixture ingest does', () => {
  const weeks = [
    ['Qualifying Final', '6'],
    ['Elimination Final', '6'],
    ['Semi Final', '7'],
    ['Preliminary Final', '8'],
    ['Grand Final', '9'],
  ];
  for (const [label, round] of weeks) {
    const result = exportFixtureRows({ round: `${round}L`, relabel: ['Qualifying Final', label] });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(
      parseCsv(result.stdout).map((row) => [row.round, row.player_name]),
      [[round, 'Dylan Moore']],
      label
    );
  }
});

test('fetcher fails closed on a round label it cannot number', () => {
  const result = exportFixtureRows({ round: '5L', relabel: ['Qualifying Final', 'Finals Week 1'] });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unknown Footywire round: Finals Week 1/);
});

test('fetcher fails closed when fitzRoy drops a required column or the round has no rows', () => {
  const missing = exportFixtureRows({ round: '5L', dropColumn: 'ITC' });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /missing required columns: ITC/);

  const noEfficiency = exportFixtureRows({ round: '5L', dropColumn: 'DE' });
  assert.notEqual(noEfficiency.status, 0);
  assert.match(noEfficiency.stderr, /missing required columns: DE/);

  const empty = exportFixtureRows({ round: '7L' });
  assert.notEqual(empty.status, 0);
  assert.match(empty.stderr, /no rows for round 7/);
});

test('fetcher exports a multi-round range in one pass and fails closed on invalid round selectors', () => {
  const rangeExpr = [
    `source(${JSON.stringify(FETCHER)});`,
    `fixture <- read.csv(${JSON.stringify(FITZROY_FIXTURE)}, check.names = FALSE, stringsAsFactors = FALSE);`,
    'write.csv(footywire_export_rows(fixture, round_range = c(5L, 6L)), stdout(), row.names = FALSE)',
  ].join(' ');
  const ranged = spawnSync('Rscript', ['--vanilla', '-e', rangeExpr], { encoding: 'utf8' });
  assert.equal(ranged.status, 0, ranged.stderr);
  assert.deepEqual(
    parseCsv(ranged.stdout).map((row) => [row.round, row.player_name]),
    [
      ['5', 'Matt Crouch'],
      ['5', 'Mitchell Hinge'],
      ['6', 'Dylan Moore'],
    ]
  );

  for (const invalid of ['abc', '0', '10-5', '-1']) {
    const res = spawnSync(
      'Rscript',
      [
        '--vanilla',
        '-e',
        `source(${JSON.stringify(FETCHER)}); parse_round_selector(${JSON.stringify(invalid)})`,
      ],
      { encoding: 'utf8' }
    );
    assert.notEqual(res.status, 0, `expected ${invalid} to fail`);
  }
});
