const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { buildMatchResults, completeResultRows } = require('../dist/resultIngest');
const { completePlayerStatRows } = require('../dist/statsIngest');

const ETL = path.join(__dirname, '..');
const STUB = path.join(__dirname, 'fixtures', 'footywireStub.R');

// fitzRoy reads the season page's biggest table only, at 100 rows or more.
const CLUBS = [
  ['Adelaide', 'Geelong'],
  ['Brisbane Lions', 'Carlton'],
  ['Collingwood', 'Essendon'],
  ['Fremantle', 'Gold Coast'],
  ['GWS', 'Hawthorn'],
  ['Melbourne', 'North Melbourne'],
  ['Port Adelaide', 'Richmond'],
  ['St Kilda', 'Sydney'],
  ['West Coast', 'Footscray'],
];
function season({ posted = () => true, finals = [] } = {}) {
  const games = [];
  for (let round = 1; round <= 12; round += 1) {
    for (const [first, second] of CLUBS) {
      const [home, away] = round % 2 ? [first, second] : [second, first];
      const date = new Date(Date.UTC(2026, 2, 12 + (round - 1) * 7)).toISOString().slice(0, 10);
      games.push({ id: String(11000 + games.length), round: `Round ${round}`, date, home, away });
    }
  }
  for (const [round, home, away] of finals) {
    games.push({ id: String(11000 + games.length), round, date: '2026-09-05', home, away });
  }
  return games.map((game, index) => ({ ...game, posted: posted(game, index) }));
}

const request = (round, home, away) => ({
  matchUid: `2026-R${round}-${home}-${away}`,
  round,
  home,
  away,
});

/** Runs a fetcher's main() on fitzRoy's own code, with only its network calls replaced. */
function runFetcher(fetcher, args, { games = season(), broken = '', postsDuring = '' } = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), 'statly-footywire-'));
  try {
    const log = path.join(folder, 'requests.log');
    writeFileSync(path.join(folder, 'season.json'), JSON.stringify(games));
    writeFileSync(log, '');
    const result = spawnSync(
      'Rscript',
      [
        '--vanilla',
        '-e',
        `.libPaths("~/R/library"); source(${JSON.stringify(STUB)}); source('${fetcher}'); main()`,
        '2026',
        ...args,
      ],
      {
        cwd: ETL,
        encoding: 'utf8',
        env: {
          ...process.env,
          SEASON: '',
          ROUND: '',
          STUB_SEASON: path.join(folder, 'season.json'),
          STUB_LOG: log,
          STUB_BROKEN: broken,
          STUB_POSTS: postsDuring,
        },
      }
    );
    if (result.error) throw result.error;
    const lines = result.stdout.split('\n').filter(Boolean).map(JSON.parse);
    const requests = readFileSync(log, 'utf8').split('\n').filter(Boolean);
    return {
      status: result.status,
      stderr: result.stderr,
      lines,
      rows: lines.filter((line) => line.end_of_stats === undefined),
      end: lines.find((line) => line.end_of_stats !== undefined),
      listPages: requests.filter((line) => line.includes('ft_match_list')).length,
      matchPages: requests.filter((line) => line.includes('ft_match_statistics')).length,
      downloads: requests.filter((line) => line.startsWith('rda')).length,
    };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const fetchRequested = (requested, options) =>
  runFetcher('fetch_fw_round.R', ['', JSON.stringify(requested)], options);
const fetchResults = (requested, options) =>
  runFetcher('fetch_fw_results.R', ['', JSON.stringify(requested)], options);

const matchesIn = (rows) =>
  [...new Set(rows.map((row) => `${row.round} ${[row.team, row.opposition].sort().join(' v ')}`))]
    .sort()
    .join(', ');

test('fetches two pages for each requested match and never the all-seasons file', () => {
  const result = fetchRequested([
    request(12, 'Geelong', 'Adelaide'),
    request(11, 'West Coast', 'Western Bulldogs'),
  ]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(matchesIn(result.rows), '11 Footscray v West Coast, 12 Adelaide v Geelong');
  assert.deepEqual(result.end, { end_of_stats: 88, not_posted: [] });
  assert.equal(completePlayerStatRows(result.lines).length, 88);
  assert.deepEqual(
    [result.listPages, result.matchPages, result.downloads],
    [2, 4, 0],
    '108 matches are posted; only the two requested ones may be read'
  );
});

test('reports a requested match Footywire has not posted, and reads no match page for it', () => {
  const games = season({ posted: (_game, index) => index < 106 });
  const result = fetchRequested([request(12, 'Footscray', 'West Coast')], { games });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.lines, [
    { end_of_stats: 0, not_posted: ['2026-R12-Footscray-West Coast'] },
  ]);
  assert.deepEqual([result.listPages, result.matchPages, result.downloads], [2, 0, 0]);
});

test('pairs a posted match with its own page row when an earlier match is not posted', () => {
  // The first game of the season is postponed, so the posted ids no longer line up by position.
  const games = season({ posted: (_game, index) => index !== 0 });
  const result = fetchRequested([request(1, 'Brisbane Lions', 'Carlton')], { games });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(matchesIn(result.rows), '1 Brisbane Lions v Carlton');
});

test('numbers a final from the fixture, and tells it from the same clubs in the season', () => {
  const games = season({ finals: [['Qualifying Final', 'Adelaide', 'Geelong']] });
  const result = fetchRequested([request(13, 'Adelaide', 'Geelong')], { games });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(matchesIn(result.rows), '13 Adelaide v Geelong');
  assert.equal(result.matchPages, 2);
});

test('writes no end line when a match page fails or a match is not in the fixture', () => {
  const failed = fetchRequested(
    [request(1, 'Adelaide', 'Geelong'), request(1, 'Brisbane Lions', 'Carlton')],
    { broken: '11001' }
  );
  assert.notEqual(failed.status, 0);
  assert.deepEqual(failed.lines, []);

  const unknown = fetchRequested([request(1, 'Geelong', 'Adelaide')]);
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /fixture does not list .*2026-R1-Geelong-Adelaide/);
  assert.deepEqual([unknown.lines, unknown.matchPages], [[], 0]);
});

test('every canonical club name finds its Footywire match', () => {
  // `AflMatch` calls the Bulldogs Western Bulldogs; Footywire's fixture calls them Footscray.
  const requested = CLUBS.map(([home, away]) =>
    request(1, home, away === 'Footscray' ? 'Western Bulldogs' : away)
  );
  const result = fetchRequested(requested, { games: season({ posted: () => false }) });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.end.not_posted.length, 9);
});

test('results: reads one page for each requested match, and the same rows as a season read', () => {
  const requested = [
    request(12, 'Geelong', 'Adelaide'),
    request(11, 'West Coast', 'Western Bulldogs'),
  ];
  const result = fetchResults(requested);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.lines.at(-1), { end_of_results: 2, not_posted: [] });
  assert.deepEqual(
    [result.listPages, result.matchPages],
    [3, 2],
    '108 matches are posted; only the two requested ones may be read'
  );
  const rows = completeResultRows(result.lines);
  assert.deepEqual(
    buildMatchResults(rows).map((match) => match.matchUid),
    ['2026-R11-WCE-WBD', '2026-R12-GEE-ADE']
  );

  const season = completeResultRows(runFetcher('fetch_fw_results.R', []).lines);
  assert.equal(season.length, 108);
  const ids = rows.map((row) => row.match_id);
  assert.deepEqual(
    rows,
    season.filter((row) => ids.includes(row.match_id))
  );
});

test('results: reports a match that is not posted, and reads only the match list for it', () => {
  const games = season({ posted: (_game, index) => index < 106 });
  const result = fetchResults([request(12, 'Footscray', 'West Coast')], { games });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.lines, [
    { end_of_results: 0, not_posted: ['2026-R12-Footscray-West Coast'] },
  ]);
  assert.deepEqual([result.listPages, result.matchPages], [2, 0]);
});

test('results: numbers a final from the fixture', () => {
  const games = season({ finals: [['Grand Final', 'Adelaide', 'Geelong']] });
  const result = fetchResults([request(16, 'Adelaide', 'Geelong')], { games });
  assert.equal(result.status, 0, result.stderr);
  const [final] = buildMatchResults(completeResultRows(result.lines));
  assert.deepEqual([final.round, final.matchUid], [16, '2026-R16-ADE-GEE']);
});

test('results: writes nothing when the match list changes during the fetch, or a page fails', () => {
  const games = season({ posted: (_game, index) => index < 107 });
  const requested = [request(12, 'Geelong', 'Adelaide')];
  const changed = fetchResults(requested, { games, postsDuring: '11107' });
  assert.notEqual(changed.status, 0);
  assert.match(changed.stderr, /match list changed during the fetch/);
  assert.deepEqual(changed.lines, []);

  const failed = fetchResults(requested, { games, broken: '11099' });
  assert.notEqual(failed.status, 0);
  assert.deepEqual(failed.lines, []);
});

test('a fixture refresh reads the season list once, for the games and the posted count', () => {
  const before = (count) => (_game, index) => index < count;
  for (const count of [0, 100, 108]) {
    const result = runFetcher('fetch_fw_fixture.R', [], {
      games: season({ posted: before(count) }),
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.listPages, 1);
    assert.equal(result.matchPages, 0);
    assert.equal(result.rows.length, 108);
    assert.deepEqual([...new Set(result.rows.map((row) => row.completed_match_count))], [count]);
  }
});
