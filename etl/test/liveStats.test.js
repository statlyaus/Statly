const assert = require('node:assert/strict');
const test = require('node:test');

const { createAflApi, readPlayerLines, startLiveStats } = require('../dist/liveStats');

const START = Date.parse('2027-03-17T08:30:00.000Z');
const MATCH = {
  matchUid: '2027-R1-SYD-GEE',
  homeTeam: 'Sydney',
  awayTeam: 'Geelong',
  startMs: START,
};
const OTHER = {
  matchUid: '2027-R1-GCS-GWS',
  homeTeam: 'Gold Coast',
  awayTeam: 'GWS',
  startMs: START,
};

/** An AFL match as the site lists it. In the Indigenous round it lists some clubs by another name. */
const listed = (id, home, away, status = 'LIVE') => ({
  providerId: id,
  utcStartTime: '2027-03-17T08:30:00.000+0000',
  status,
  home: { team: { providerId: home, name: 'A name that changes' } },
  away: { team: { providerId: away, name: 'Another' } },
});
const SYD_GEE = listed('CD_M1', 'CD_T160', 'CD_T70');
const GCS_GWS = listed('CD_M2', 'CD_T1000', 'CD_T1010');

/** One player as the AFL sends him, with only the parts we read. */
function player(teamId, number, stats = {}, extended = {}) {
  return {
    teamId,
    player: {
      player: {
        player: {
          playerId: `CD_I${teamId.slice(4)}${number}`,
          playerName: { givenName: 'Test', surname: `Player${number}` },
        },
      },
    },
    playerStats: {
      timeOnGroundPercentage: 80,
      stats: {
        goals: 2,
        behinds: 1,
        kicks: 12,
        handballs: 8,
        disposals: 20,
        marks: 5,
        tackles: 4,
        contestedPossessions: 9,
        uncontestedPossessions: 11,
        inside50s: 3,
        contestedMarks: 1,
        hitouts: 6,
        onePercenters: 2,
        disposalEfficiency: 75,
        clangers: 3,
        freesFor: 1,
        freesAgainst: 2,
        rebound50s: 0,
        goalAssists: 1,
        intercepts: 5,
        metresGained: -12,
        scoreInvolvements: 7,
        turnovers: 4,
        clearances: { totalClearances: 6 },
        ...stats,
        extendedStats: { effectiveDisposals: 15, ...extended },
      },
    },
  };
}
const side = (teamId, count = 23) =>
  Array.from({ length: count }, (_, index) => player(teamId, index + 1));
const body = (home = side('CD_T160'), away = side('CD_T70')) => ({
  homeTeamPlayerStats: home,
  awayTeamPlayerStats: away,
});
const clubs = [MATCH.homeTeam, MATCH.awayTeam];

test('reads each player with the stat names Footywire rows are stored under', () => {
  const lines = readPlayerLines(body(), clubs);
  assert.equal(lines.length, 46);
  assert.deepEqual(lines[0], {
    aflPlayerId: 'CD_I1601',
    name: 'Test Player1',
    team: 'Sydney',
    teamAbbr: 'SYD',
    stats: {
      kicks: 12,
      handballs: 8,
      disposals: 20,
      marks: 5,
      tackles: 4,
      goals: 2,
      behinds: 1,
      hit_outs: 6,
      clearances: 6,
      inside_50s: 3,
      rebound_50s: 0,
      clangers: 3,
      contested_possessions: 9,
      uncontested_possessions: 11,
      frees_for: 1,
      frees_against: 2,
      one_percenters: 2,
      goal_assists: 1,
      turnovers: 4,
      intercepts: 5,
      metres_gained: -12,
      contested_marks: 1,
      effective_disposals: 15,
      disposal_efficiency: 75,
      score_involvements: 7,
      minutes: null,
      tog_pct: 80,
    },
  });
  assert.equal(lines[45].teamAbbr, 'GEE');
});

test('leaves a stat out when there is nothing to report, never a zero', () => {
  const home = side('CD_T160');
  home[0] = player('CD_T160', 1, { disposals: 0, disposalEfficiency: 0, tackles: null });
  const [line] = readPlayerLines(body(home), clubs);
  assert.equal(line.stats.disposal_efficiency, null, 'no disposals, so no efficiency');
  assert.equal(line.stats.tackles, null);
});

test('refuses a match that is short of players, has the wrong clubs or has a stat that cannot be', () => {
  const refuses = (value, reason) => assert.throws(() => readPlayerLines(value, clubs), reason);
  refuses(body(side('CD_T160', 21)), /Sydney has 21 players/);
  refuses(body(side('CD_T160'), side('CD_T80')), /CD_T80/);
  refuses({ homeTeamPlayerStats: side('CD_T160') }, /players/);
  const twice = side('CD_T160');
  twice[1] = twice[0];
  refuses(body(twice), /twice/);
  for (const bad of [{ goals: -1 }, { goals: '2' }, { goals: 1.5 }, { disposalEfficiency: 101 }]) {
    const home = side('CD_T160');
    home[3] = player('CD_T160', 4, bad);
    refuses(body(home), /goals|disposal_efficiency/);
  }
});

/** The AFL's three addresses, faked. `state` can be changed while a test runs. */
function fakeAfl(t, state = {}) {
  const calls = [];
  const afl = {
    matches: [SYD_GEE],
    stats: { CD_M1: body(), CD_M2: body(side('CD_T1000'), side('CD_T1010')) },
    status: 200,
    token: 'one',
    ...state,
  };
  t.mock.method(globalThis, 'fetch', async (url, { method = 'GET', headers = {} } = {}) => {
    const { pathname, searchParams } = new URL(url);
    calls.push(`${method} ${pathname}`);
    if (pathname.endsWith('/WMCTok')) return Response.json({ token: afl.token });
    if (pathname.endsWith('/matches')) {
      afl.range = [searchParams.get('startDate'), searchParams.get('endDate')];
      return Response.json({ matches: afl.matches });
    }
    if (headers['x-media-mis-token'] !== afl.token) return new Response('', { status: 401 });
    if (afl.status !== 200) return new Response('', { status: afl.status });
    const stats = afl.stats[pathname.split('/').at(-1)];
    return stats ? Response.json(stats) : new Response('', { status: 404 });
  });
  return Object.assign(afl, { calls });
}

const statCalls = (afl) => afl.calls.filter((call) => call.includes('/playerStats/')).length;

/** Runs the mocked clock forward in steps, letting requests and saves settle between them. */
async function pass(t, seconds) {
  for (let left = seconds; left > 0; left -= 10) {
    t.mock.timers.tick(10_000);
    for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
  }
}

function start(t, matches = [MATCH]) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START + 3_600_000 });
  const saves = [];
  const stop = startLiveStats({
    enabled: true,
    store: {
      readMatches: async () => matches,
      write: async (rows) => void saves.push(...rows),
    },
  });
  return { saves, stop };
}

test('stays off, and reads nothing, until it is switched on', async (t) => {
  const afl = fakeAfl(t);
  const store = {
    readMatches: () => assert.fail('read'),
    write: () => assert.fail('wrote'),
  };
  assert.equal(process.env.AFL_LIVE_STATS, undefined);
  await startLiveStats({ store })();
  assert.deepEqual(afl.calls, []);
});

test('asks the AFL nothing while no match is on', async (t) => {
  const afl = fakeAfl(t);
  const { stop } = start(t, []);
  await pass(t, 180);
  assert.deepEqual(afl.calls, []);
  await stop();
});

test('saves the players of a match that is on once a minute, with one token', async (t) => {
  const afl = fakeAfl(t);
  const { saves, stop } = start(t);
  await pass(t, 10);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].matchUid, MATCH.matchUid);
  assert.equal(saves[0].players.length, 46);
  assert.deepEqual(afl.range, ['2027-03-15', '2027-03-19']);
  await pass(t, 120);
  assert.equal(saves.length, 3);
  assert.equal(afl.calls.filter((call) => call.startsWith('POST')).length, 1);
  await stop();
});

test('gets a new token when the old one runs out', async (t) => {
  const afl = fakeAfl(t);
  const { saves, stop } = start(t);
  await pass(t, 10);
  afl.token = 'two';
  await pass(t, 60);
  assert.equal(saves.length, 2);
  await stop();
});

test('stops asking about a match once its full-time numbers are saved', async (t) => {
  const afl = fakeAfl(t);
  const { saves, stop } = start(t);
  await pass(t, 10);
  afl.matches = [{ ...SYD_GEE, status: 'CONCLUDED' }];
  await pass(t, 60);
  const calls = afl.calls.length;
  assert.equal(saves.length, 2);
  await pass(t, 180);
  assert.equal(afl.calls.length, calls);
  await stop();
});

test('one bad match does not hold up another, and a match with no teams yet is no fault', async (t) => {
  const errors = t.mock.method(console, 'error', () => undefined);
  const afl = fakeAfl(t, { matches: [SYD_GEE, GCS_GWS] });
  afl.stats.CD_M1 = body(side('CD_T160', 3));
  const { saves, stop } = start(t, [MATCH, OTHER]);
  await pass(t, 10);
  assert.deepEqual(
    saves.map((row) => row.matchUid),
    [OTHER.matchUid]
  );
  assert.equal(errors.mock.callCount(), 1);
  delete afl.stats.CD_M1;
  await pass(t, 60);
  assert.equal(errors.mock.callCount(), 1);
  assert.equal(saves.length, 2);
  await stop();
});

test('asks less and less often while it is refused, then recovers', async (t) => {
  t.mock.method(console, 'error', () => undefined);
  const afl = fakeAfl(t, { status: 403 });
  const { saves, stop } = start(t);
  await pass(t, 3_600);
  const refused = statCalls(afl);
  assert.ok(refused >= 5 && refused <= 10, `${refused} requests in an hour`);
  assert.equal(saves.length, 0);
  afl.status = 200;
  await pass(t, 600);
  assert.ok(saves.length >= 1);
  await stop();
});

test('lists matches with their clubs, and skips one with a club we do not know', async (t) => {
  fakeAfl(t, { matches: [SYD_GEE, listed('CD_M9', 'CD_T160', 'CD_T9999')] });
  const matches = await createAflApi().listMatches(START, START);
  assert.deepEqual(matches, [
    { id: 'CD_M1', clubs: ['Sydney', 'Geelong'], startMs: START, concluded: false },
  ]);
});
