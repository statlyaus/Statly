/**
 * AFL scores while matches are played, from Squiggle's event stream (https://api.squiggle.com.au,
 * "The Event API"), written to `AflLiveScore` for display. Footywire posts a score only after full
 * time. Nothing here decides a tip, a Gauntlet pick or a fantasy matchup: those read official results.
 *
 * Squiggle is free on conditions this file keeps: a User-Agent with a contact email, one long-lived
 * connection to each channel in place of polling, and no connection when no match is on. Without
 * `SQUIGGLE_CONTACT_EMAIL` it stays off. A failure here is logged and never stops the stats import.
 */
import type { LiveScoreStore, LiveScoreWrite, WindowMatch } from './liveScoreStore';

/** Every score change. */
const EVENTS_URL = 'https://sse.squiggle.com.au/events';
/** The games on, with their scores, on connecting; then games starting and finishing. */
const GAMES_URL = 'https://sse.squiggle.com.au/games';

const CHECK_WINDOW_MS = 60_000;
const FLUSH_MS = 5_000;
/** How often an unchanged score is vouched for. The site calls a score delayed after three minutes. */
const VOUCH_MS = 60_000;
/** A stream that has sent nothing for this long, not even a keep-alive, is treated as dropped. */
const SILENT_MS = 150_000;
const HEALTHY_MS = 60_000;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;
const OPENS_BEFORE_MS = 10 * 60_000;
const CLOSES_AFTER_MS = 5 * 60 * 60_000;

/** Squiggle's team ids, to the club names the fixture stores (`CLUBS` in fixtureIngest.ts). */
const SQUIGGLE_CLUBS: Readonly<Record<number, string>> = {
  1: 'Adelaide',
  2: 'Brisbane Lions',
  3: 'Carlton',
  4: 'Collingwood',
  5: 'Essendon',
  6: 'Fremantle',
  7: 'Geelong',
  8: 'Gold Coast',
  9: 'GWS',
  10: 'Hawthorn',
  11: 'Melbourne',
  12: 'North Melbourne',
  13: 'Port Adelaide',
  14: 'Richmond',
  15: 'St Kilda',
  16: 'Sydney',
  17: 'West Coast',
  18: 'Western Bulldogs',
};

export type StreamEvent = { event: string; data: unknown };

/** Splits a server-sent event stream into events. Comments (keep-alives) and unreadable data give none. */
export function createEventParser(): (chunk: string) => StreamEvent[] {
  let buffer = '';
  let event = '';
  let data: string[] = [];
  return (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    const events: StreamEvent[] = [];
    for (const raw of lines) {
      const line = raw.replace(/\r$/, '');
      if (line === '') {
        if (data.length > 0) {
          try {
            events.push({ event, data: JSON.parse(data.join('\n')) });
          } catch {
            console.warn(`Squiggle sent an unreadable "${event}" event; skipped`);
          }
        }
        event = '';
        data = [];
      } else if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        data.push(line.slice(5).trimStart());
      }
    }
    return events;
  };
}

type Game = {
  homeTeam: string;
  awayTeam: string;
  startMs: number;
  homePoints: number;
  awayPoints: number;
  homeGoals: number | null;
  awayGoals: number | null;
  clock: string | null;
  percentComplete: number;
};

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A whole number from 0 to `max`, or null for anything else. */
function wholeNumber(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
    ? value
    : null;
}

/** No AFL side has scored 300 points. */
const points = (value: unknown) => wholeNumber(value, 300);
/** A side's goals, only if they and its behinds make up its points. */
const goalsFor = (total: number, goals: unknown, behinds: unknown): number | null =>
  typeof goals === 'number' && typeof behinds === 'number' && behinds >= 0 && goals >= 0
    ? Number.isInteger(goals) && goals * 6 + behinds === total
      ? goals
      : null
    : null;
const percent = (value: unknown) => wholeNumber(value, 100);
const clockText = (value: unknown) =>
  typeof value === 'string' && value.trim() !== ''
    ? value.trim().replace(/\s+/g, ' ').slice(0, 20)
    : null;

function readGame(value: unknown): { id: number; game: Game } | null {
  if (!isFields(value)) return null;
  const homeTeam = SQUIGGLE_CLUBS[Number(value.hteam)];
  const awayTeam = SQUIGGLE_CLUBS[Number(value.ateam)];
  const startMs = Date.parse(String(value.date));
  const percentComplete = percent(value.complete);
  const unplayed = percentComplete === 0 ? 0 : null;
  const homePoints = points(value.hscore ?? unplayed);
  const awayPoints = points(value.ascore ?? unplayed);
  if (
    typeof value.id !== 'number' ||
    !homeTeam ||
    !awayTeam ||
    Number.isNaN(startMs) ||
    homePoints === null ||
    awayPoints === null ||
    percentComplete === null
  ) {
    return null;
  }
  return {
    id: value.id,
    game: {
      homeTeam,
      awayTeam,
      startMs,
      homePoints,
      awayPoints,
      homeGoals: goalsFor(homePoints, value.hgoals, value.hbehinds),
      awayGoals: goalsFor(awayPoints, value.agoals, value.abehinds),
      clock: clockText(value.timestr),
      percentComplete,
    },
  };
}

const SAME_MATCH_MS = 36 * 60 * 60_000;

export interface ScoreBoard {
  apply(event: StreamEvent): void;
  /** Rows to write: matches whose score or clock changed, or with `all` every match that has started. */
  take(matches: readonly WindowMatch[], options: { all: boolean; at: Date }): LiveScoreWrite[];
  isFinished(match: WindowMatch): boolean;
}

/** The scores of the games Squiggle has told us about, joined to the stored fixture. */
export function createScoreBoard(): ScoreBoard {
  const games = new Map<number, Game>();
  const changed = new Set<number>();

  const gameFor = (match: WindowMatch): [number, Game] | undefined =>
    [...games].find(
      ([, game]) =>
        game.homeTeam === match.homeTeam &&
        game.awayTeam === match.awayTeam &&
        Math.abs(game.startMs - match.startMs) < SAME_MATCH_MS
    );

  const put = (value: unknown) => {
    const read = readGame(value);
    if (!read) return;
    games.set(read.id, read.game);
    changed.add(read.id);
  };

  return {
    apply({ event, data }) {
      if (event === 'games') {
        if (!Array.isArray(data)) return;
        // The full list of games on. One that has left it ended while we were not listening, so its
        // last score here cannot be stood by.
        const listed = new Set(data.map((game) => (isFields(game) ? game.id : null)));
        for (const [id, game] of games) {
          if (!listed.has(id) && game.percentComplete < 100) games.delete(id);
        }
        data.forEach(put);
        return;
      }
      if (event === 'addGame' || event === 'removeGame' || event === 'game') {
        put(data);
        return;
      }
      if (!isFields(data) || typeof data.gameid !== 'number') return;
      const game = games.get(data.gameid);
      if (!game) return;
      const score = isFields(data.score) ? data.score : null;
      const homePoints = points(score?.hscore) ?? game.homePoints;
      const awayPoints = points(score?.ascore) ?? game.awayPoints;
      games.set(data.gameid, {
        ...game,
        homePoints,
        awayPoints,
        // Goals counted for an earlier score do not describe a new one.
        homeGoals:
          goalsFor(homePoints, score?.hgoals, score?.hbehinds) ??
          (homePoints === game.homePoints ? game.homeGoals : null),
        awayGoals:
          goalsFor(awayPoints, score?.agoals, score?.abehinds) ??
          (awayPoints === game.awayPoints ? game.awayGoals : null),
        clock: clockText(data.timestr) ?? game.clock,
        percentComplete: percent(data.complete) ?? game.percentComplete,
      });
      changed.add(data.gameid);
    },
    take(matches, { all, at }) {
      const writes: LiveScoreWrite[] = [];
      for (const match of matches) {
        const found = gameFor(match);
        if (!found) continue;
        const [id, game] = found;
        // Listed hours ahead at nil-all: there is no score to show until play starts.
        if (game.percentComplete === 0) continue;
        if (!changed.has(id) && !all) continue;
        const { homePoints, awayPoints, homeGoals, awayGoals, clock, percentComplete } = game;
        writes.push({
          matchUid: match.matchUid,
          homePoints,
          awayPoints,
          homeGoals,
          awayGoals,
          clock,
          percentComplete,
          checkedAt: at,
        });
      }
      changed.clear();
      return writes;
    },
    isFinished: (match) => gameFor(match)?.[1].percentComplete === 100,
  };
}

export const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });

/** Reads one channel until it ends, fails, or goes silent. `onOpen` runs once Squiggle accepts it. */
async function readStream(
  url: string,
  userAgent: string,
  signal: AbortSignal,
  onOpen: () => void,
  onEvents: (events: StreamEvent[]) => void
): Promise<void> {
  const connection = new AbortController();
  const stop = () => connection.abort();
  signal.addEventListener('abort', stop);
  let silence = setTimeout(stop, SILENT_MS);
  try {
    if (signal.aborted) return;
    const response = await fetch(url, {
      headers: { Accept: 'text/event-stream', 'User-Agent': userAgent },
      signal: connection.signal,
    });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    onOpen();
    const parse = createEventParser();
    const decoder = new TextDecoder();
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      clearTimeout(silence);
      silence = setTimeout(stop, SILENT_MS);
      onEvents(parse(decoder.decode(chunk, { stream: true })));
    }
    if (!signal.aborted) console.warn(`Squiggle closed ${url}`);
  } catch (error) {
    if (!signal.aborted) console.warn(`Live score stream ${url} dropped:`, error);
  } finally {
    clearTimeout(silence);
    signal.removeEventListener('abort', stop);
    connection.abort();
  }
}

/**
 * Holds both channels open until told to stop. If one drops, both are opened again, the games second:
 * their opening list carries any score missed while the events were down. `setCurrent` says whether
 * the board can be trusted as it stands: from that list until either channel drops.
 */
async function followScores(
  userAgent: string,
  signal: AbortSignal,
  onEvents: (events: StreamEvent[]) => void,
  setCurrent: (current: boolean) => void
): Promise<void> {
  let retryMs = RETRY_MIN_MS;
  while (!signal.aborted) {
    const openedMs = Date.now();
    const pair = new AbortController();
    const stop = () => pair.abort();
    signal.addEventListener('abort', stop);
    let games: Promise<void> = Promise.resolve();
    const events = readStream(
      EVENTS_URL,
      userAgent,
      pair.signal,
      () => {
        games = readStream(
          GAMES_URL,
          userAgent,
          pair.signal,
          () => undefined,
          (received) => {
            onEvents(received);
            if (received.some(({ event }) => event === 'games')) setCurrent(true);
          }
        ).finally(stop);
      },
      onEvents
    ).finally(stop);
    await events;
    await games;
    setCurrent(false);
    signal.removeEventListener('abort', stop);
    // A connection that held for a while was healthy: its end is not one more failure in a row.
    if (Date.now() - openedMs > HEALTHY_MS) retryMs = RETRY_MIN_MS;
    await wait(retryMs, signal);
    retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
  }
}

/**
 * Keeps `AflLiveScore` current while a match is on. Returns a function that stops it. The caller owns
 * the store's database connection.
 */
export function startLiveScores({
  store,
  contactEmail = process.env.SQUIGGLE_CONTACT_EMAIL?.trim(),
}: {
  store: LiveScoreStore;
  contactEmail?: string;
}): () => Promise<void> {
  if (!contactEmail) {
    console.log('Live scores are off: SQUIGGLE_CONTACT_EMAIL is not set.');
    return async () => undefined;
  }
  const userAgent = `Statly live AFL scores - ${contactEmail}`;
  const stopped = new AbortController();
  const board = createScoreBoard();
  let streams: { stop: AbortController; done: Promise<void> } | null = null;
  let matches: WindowMatch[] = [];
  let current = false;
  let checkedAt = 0;
  let vouchedAt = 0;
  // Kept until saved, each with the time it was true, so a late save cannot make an old score look new.
  const unsaved = new Map<string, LiveScoreWrite>();

  const checkWindow = async (now: number) => {
    matches = await store.readMatches(now - CLOSES_AFTER_MS, now + OPENS_BEFORE_MS);
    const playing = matches.some((match) => !board.isFinished(match));
    if (playing && !streams) {
      const stop = new AbortController();
      const done = followScores(
        userAgent,
        stop.signal,
        (events) => events.forEach((event) => board.apply(event)),
        (value) => {
          current = value && !stop.signal.aborted;
        }
      );
      streams = { stop, done };
      console.log(`Live scores: listening for ${matches.length} matches`);
    } else if (!playing && streams) {
      streams.stop.abort();
      await streams.done;
      streams = null;
      console.log('Live scores: no match on');
    }
  };

  const run = async () => {
    while (!stopped.signal.aborted) {
      try {
        const now = Date.now();
        if (now - checkedAt >= CHECK_WINDOW_MS) {
          checkedAt = now;
          await checkWindow(now);
        }
        const vouch = current && now - vouchedAt >= VOUCH_MS;
        if (vouch) vouchedAt = now;
        for (const row of board.take(matches, { all: vouch, at: new Date(now) })) {
          unsaved.set(row.matchUid, row);
        }
        if (unsaved.size > 0) {
          await store.write([...unsaved.values()]);
          unsaved.clear();
        }
      } catch (error) {
        console.error('Live scores were not saved:', error);
      }
      await wait(FLUSH_MS, stopped.signal);
    }
  };

  const running = run();
  return async () => {
    stopped.abort();
    streams?.stop.abort();
    await running;
    await streams?.done;
  };
}
