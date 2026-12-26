const assert = require('node:assert/strict');
const test = require('node:test');

const { createEventParser, createScoreBoard, startLiveScores } = require('../dist/liveScores');

// Squiggle's own example game, from its Event API documentation.
const GAME = {
  id: 8706,
  year: 2022,
  round: 5,
  hteam: 10,
  ateam: 7,
  date: '2022-04-18T05:20:00.000Z',
  complete: 75,
  winner: null,
  hscore: 64,
  ascore: 76,
  timestr: '3/4 Time',
};
const MATCH = {
  matchUid: '2022-R5-HAW-GEE',
  homeTeam: 'Hawthorn',
  awayTeam: 'Geelong',
  startMs: Date.parse(GAME.date),
};
const AT = new Date('2022-04-18T07:00:00Z');
const take = (board, all = false) => board.take([MATCH], { all, at: AT });

test('reads events split across chunks and ignores keep-alives and bad data', () => {
  const parse = createEventParser();
  assert.deepEqual(parse('event:timestr\nid:1\nda'), []);
  assert.deepEqual(parse('ta:{"gameid":1}\r\n\r\n:\n:\nevent:x\ndata:{bad\n\n'), [
    { event: 'timestr', data: { gameid: 1 } },
  ]);
});

test('follows a match from its first listing to full time', () => {
  const board = createScoreBoard();
  board.apply({ event: 'games', data: [GAME] });
  assert.deepEqual(take(board), [
    {
      matchUid: MATCH.matchUid,
      homePoints: 64,
      awayPoints: 76,
      homeGoals: null,
      awayGoals: null,
      clock: '3/4 Time',
      percentComplete: 75,
      checkedAt: AT,
    },
  ]);
  assert.deepEqual(take(board), [], 'nothing changed');

  board.apply({
    event: 'score',
    data: {
      gameid: 8706,
      type: 'behind',
      complete: 78,
      timestr: 'Q4  4:36',
      score: { hscore: 64, ascore: 77 },
    },
  });
  const [row] = take(board);
  assert.equal(row.awayPoints, 77);
  assert.equal(row.clock, 'Q4 4:36');
  assert.equal(take(board, true).length, 1, 'an unchanged score is vouched for');

  assert.equal(board.isFinished(MATCH), false);
  board.apply({
    event: 'removeGame',
    data: { ...GAME, complete: 100, hscore: 92, ascore: 80, timestr: 'Full Time' },
  });
  assert.equal(take(board)[0].percentComplete, 100);
  assert.equal(board.isFinished(MATCH), true);
});

test('keeps goals only while they make up the points', () => {
  const board = createScoreBoard();
  const goals = () => {
    const [row] = take(board, true);
    return [row.homeGoals, row.awayGoals];
  };
  board.apply({
    event: 'game',
    data: { ...GAME, hgoals: 9, hbehinds: 10, agoals: 11, abehinds: 9 },
  });
  assert.deepEqual(goals(), [9, null], '11.9 is not 76');
  board.apply({ event: 'score', data: { gameid: 8706, score: { hscore: 64, ascore: 77 } } });
  assert.deepEqual(goals(), [9, null], 'an unchanged side keeps its goals');
  board.apply({ event: 'score', data: { gameid: 8706, score: { hscore: 70, ascore: 77 } } });
  assert.deepEqual(goals(), [null, null], 'old goals do not describe a new score');
});

test('stops standing by a game that ended while the feed was down', () => {
  const board = createScoreBoard();
  board.apply({ event: 'games', data: [GAME] });
  assert.equal(take(board, true).length, 1);
  board.apply({ event: 'games', data: [] });
  assert.deepEqual(take(board, true), []);

  board.apply({ event: 'removeGame', data: { ...GAME, complete: 100 } });
  board.apply({ event: 'games', data: [] });
  assert.equal(board.isFinished(MATCH), true, 'a finished game is remembered');
});

test('writes nothing for a match that has not started, or is not in the fixture', () => {
  const board = createScoreBoard();
  board.apply({ event: 'addGame', data: { ...GAME, complete: 0, hscore: null, ascore: null } });
  assert.deepEqual(take(board, true), []);
  board.apply({ event: 'game', data: GAME });
  const nextMeeting = { ...MATCH, startMs: MATCH.startMs + 60 * 24 * 3_600_000 };
  assert.deepEqual(board.take([nextMeeting], { all: true, at: AT }), []);
});

test('refuses values that cannot be a score', () => {
  const board = createScoreBoard();
  board.apply({ event: 'game', data: { ...GAME, hscore: -1 } });
  board.apply({ event: 'game', data: { ...GAME, hteam: 99 } });
  board.apply({ event: 'score', data: { gameid: 8706, score: { hscore: 70 } } });
  assert.deepEqual(take(board, true), []);
  board.apply({ event: 'game', data: GAME });
  board.apply({ event: 'score', data: { gameid: 8706, score: { hscore: '70', ascore: 9999 } } });
  assert.equal(take(board)[0].homePoints, 64);
});

test('stays off, and never reads the database, without a contact email', async () => {
  const store = {
    readMatches: () => assert.fail('read'),
    write: () => assert.fail('wrote'),
  };
  const stop = startLiveScores({ store, contactEmail: '' });
  await stop();
});

/** Squiggle's two channels, faked. Each connection is listed with a way to send to it and end it. */
function fakeSquiggle(t) {
  const opened = [];
  t.mock.method(globalThis, 'fetch', async (url, { headers, signal }) => {
    const channel = url.split('/').at(-1);
    const body = new ReadableStream({
      start(controller) {
        const send = (text) => controller.enqueue(new TextEncoder().encode(text));
        const drop = () => controller.close();
        opened.push({ channel, agent: headers['User-Agent'], send, drop });
        if (channel === 'games') send(`event:games\ndata:${JSON.stringify([GAME])}\n\n`);
        signal.addEventListener('abort', () => {
          try {
            controller.error(new Error('stopped'));
          } catch {
            // Already closed.
          }
        });
      },
    });
    return new Response(body);
  });
  return opened;
}

/** Runs the mocked clock forward in steps, letting streams and saves settle between them. */
async function pass(t, seconds) {
  for (let left = seconds; left > 0; left -= 5) {
    t.mock.timers.tick(5_000);
    for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
  }
}

test('saves the score of a match that is on, says who is asking, and stops cleanly', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: MATCH.startMs + 3_600_000 });
  const opened = fakeSquiggle(t);
  const saves = [];
  const stop = startLiveScores({
    contactEmail: 'scores@example.com',
    store: { readMatches: async () => [MATCH], write: async (rows) => void saves.push(...rows) },
  });
  await pass(t, 10);
  assert.equal(saves[0].matchUid, MATCH.matchUid);
  assert.deepEqual(
    opened.map(({ channel }) => channel),
    ['events', 'games']
  );
  assert.match(opened[0].agent, /scores@example\.com/);
  await stop();
});

test('reads the games again after a drop, before it stands by a score', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: MATCH.startMs + 3_600_000 });
  const opened = fakeSquiggle(t);
  const stop = startLiveScores({
    contactEmail: 'scores@example.com',
    store: { readMatches: async () => [MATCH], write: async () => undefined },
  });
  await pass(t, 10);
  opened[0].drop();
  await pass(t, 10);
  assert.deepEqual(
    opened.map(({ channel }) => channel),
    ['events', 'games', 'events', 'games']
  );
  await stop();
});

test('a database fault never makes a silent feed look current', async (t) => {
  const start = MATCH.startMs + 3_600_000;
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: start });
  t.mock.method(console, 'error', () => undefined);
  t.mock.method(console, 'warn', () => undefined);
  const opened = fakeSquiggle(t);
  const saves = [];
  let broken = false;
  const fail = () => {
    if (broken) throw new Error('database down');
  };
  const stop = startLiveScores({
    contactEmail: 'scores@example.com',
    store: {
      readMatches: async () => (fail(), [MATCH]),
      write: async (rows) => (fail(), void saves.push(...rows)),
    },
  });
  await pass(t, 90);
  const before = saves.length;
  assert.ok(before >= 2, 'an unchanged score is confirmed each minute');

  // A goal arrives while the database is down, then Squiggle goes away.
  broken = true;
  const goal = { gameid: 8706, score: { hscore: 70, ascore: 76 } };
  opened[0].send(`event:score\ndata:${JSON.stringify(goal)}\n\n`);
  await pass(t, 5);
  const goalBy = Date.now();
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  opened[0].drop();
  await pass(t, 300);
  broken = false;
  await pass(t, 300);
  const late = saves.slice(before);
  assert.equal(late.length, 1, 'the goal is saved once');
  assert.equal(late[0].homePoints, 70);
  assert.ok(late[0].checkedAt.getTime() <= goalBy + 5_000, 'with the time it was true');
  await stop();
});
