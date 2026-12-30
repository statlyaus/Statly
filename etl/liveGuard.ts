import 'dotenv/config';
import { Pool } from 'pg';

import type { RequestedMatch } from './fetchPipeline';
import { runFetchPipeline, runFixturePipeline, runResultPipeline } from './fetchPipeline';
import { FINAL_STATS_WINDOW_MS, statsWindowOpen } from './fixtureIngest';
import {
  FIXTURE_IDLE_REFRESH_MS,
  fixtureMayChange,
  RESULT_EXPECTED_WITHIN_MS,
} from './fixtureRefresh';
import { pgFixtureStore, type FixtureStore, type StartedMatch } from './fixtureStore';
import { pgLiveScoreStore } from './liveScoreStore';
import { startLiveScores } from './liveScores';
import { startLiveStats } from './liveStats';
import { pgLiveStatsStore } from './liveStatsStore';
import {
  isSweepDay,
  RESULTS_FULL_SWEEP_TIMEOUT_MS,
  RESULTS_SWEEP_RETRY_MS,
  RESULTS_SWEEP_WINDOW_MS,
} from './resultRefresh';
import { dueMatches, recordAttempt, requestedMatch, type FetchAttempts } from './statsRefresh';

let sharedPool: Pool | null = null;
let sharedFixtureStore: FixtureStore | null = null;

function getFixtureStore(): FixtureStore {
  if (sharedFixtureStore) return sharedFixtureStore;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required');
  }
  // A stalled connection must fail, not hang the loop past the end of its run.
  sharedPool = new Pool({
    connectionString,
    max: 3,
    connectionTimeoutMillis: 30_000,
    query_timeout: 60_000,
  });
  sharedFixtureStore = pgFixtureStore(sharedPool);
  return sharedFixtureStore;
}

async function closePool(): Promise<void> {
  if (sharedPool) {
    await sharedPool.end().catch(() => undefined);
    sharedPool = null;
    sharedFixtureStore = null;
  }
}

/**
 * Whether results are still arriving: a game is in progress, or a game that started recently has just
 * turned final (see statsWindowOpen). Games that started before the window are not read. Throws when
 * PostgreSQL cannot be read: "unknown" must not look like "no game", which can end the run.
 */
async function isLiveWindow(now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - FINAL_STATS_WINDOW_MS).toISOString();
  const matches = await getFixtureStore().readLiveWindowMatches(since, now.toISOString());
  const open = statsWindowOpen(matches, now);
  console.log(
    `Live window check: ${open ? 'ACTIVE' : 'INACTIVE'} (${matches.length} recent matches)`
  );
  return open;
}

const seasonAt = (now: number) => Number(process.env.SEASON) || new Date(now).getFullYear();

/**
 * Fetch and store the matches due in this pass (./statsRefresh.ts), and say whether there were any. A
 * failed fetch writes nothing and is recorded in `attempts`, so it is retried and fails the run if it
 * never succeeds. Throws when PostgreSQL cannot be read, which is not "none due".
 */
async function fetchDueMatches(input: {
  label: string;
  read: FixtureStore['readStatsMatches'];
  fetch: (options: { season: number; matches: RequestedMatch[] }) => Promise<void>;
  attempts: FetchAttempts;
  recheck: boolean;
  wanted?: (match: StartedMatch) => boolean;
}): Promise<boolean> {
  const { label, attempts, recheck, wanted = () => true } = input;
  const now = Date.now();
  const season = seasonAt(now);
  const started = await input.read(
    season,
    new Date(now - RESULTS_SWEEP_WINDOW_MS).toISOString(),
    new Date(now).toISOString()
  );
  const matches = dueMatches({ matches: started.filter(wanted), now, attempts, recheck });
  if (matches.length === 0) return false;

  const names = matches.map((match) => match.matchUid).join(', ');
  console.log(`🔄 Fetching ${label} for ${names}`);
  let failed = false;
  try {
    await input.fetch({ season, matches: matches.map(requestedMatch) });
  } catch (error) {
    failed = true;
    console.error(`${label} fetch failed for ${names}; nothing was written:`, error);
  }
  recordAttempt(attempts, matches, { now: Date.now(), failed });
  return true;
}

function refreshStatsIfDue(attempts: FetchAttempts, recheck: boolean): Promise<boolean> {
  const round = process.env.ROUND?.trim();
  return fetchDueMatches({
    label: 'Player stats',
    read: getFixtureStore().readStatsMatches,
    fetch: runFetchPipeline,
    attempts,
    recheck,
    wanted: (match) => !round || match.roundNumber === Number(round),
  });
}

/** NFR-3 (#1290) wants a result within 2 hours of the game's end. */
function refreshResultsIfDue(attempts: FetchAttempts, recheck: boolean): Promise<boolean> {
  return fetchDueMatches({
    label: 'AFL results',
    read: getFixtureStore().readResultMatches,
    fetch: runResultPipeline,
    attempts,
    recheck,
  });
}

async function gameStartsBetween(fromMs: number, toMs: number): Promise<boolean> {
  return getFixtureStore().hasGameStartingBetween(
    new Date(fromMs).toISOString(),
    new Date(toMs).toISOString()
  );
}

/**
 * Sleep with jitter
 */
function sleep(baseMs: number, jitterMs: number = 15000): Promise<void> {
  const delay = baseMs + Math.random() * jitterMs;
  console.log(`💤 Sleeping for ${Math.round(delay / 1000)}s...`);
  return new Promise((resolve) => setTimeout(resolve, delay));
}

const FIXTURE_REFRESH_MS = Number(process.env.FIXTURE_REFRESH_MS) || 15 * 60 * 1000;
const NEXT_SEASON_FIXTURE_REFRESH_MS =
  Number(process.env.NEXT_SEASON_FIXTURE_REFRESH_MS) || 6 * 60 * 60 * 1000;
let lastFixtureRefreshAt = 0;
let lastNextSeasonFixtureRefreshAt = 0;

/** Whether the stored fixture is old enough to read again (./fixtureRefresh.ts). */
async function fixtureRefreshDue(now: number): Promise<boolean> {
  const age = now - lastFixtureRefreshAt;
  if (age < FIXTURE_REFRESH_MS) return false;
  if (age >= FIXTURE_IDLE_REFRESH_MS) return true;
  const matches = await getFixtureStore().readLiveWindowMatches(
    new Date(now - RESULT_EXPECTED_WITHIN_MS).toISOString(),
    new Date(now + FIXTURE_REFRESH_MS).toISOString()
  );
  return fixtureMayChange({
    matches,
    now,
    lastRefreshAt: lastFixtureRefreshAt,
    refreshMs: FIXTURE_REFRESH_MS,
  });
}

/**
 * Refresh PostgreSQL `AflMatch` from the Footywire fixture when it is due. Match status (scheduled,
 * in_progress, final) comes from this refresh, so a failure is thrown: the caller skips the stats
 * cycle rather than gating on stale statuses.
 */
async function refreshFixtureIfDue(now = Date.now()): Promise<void> {
  if (!(await fixtureRefreshDue(now))) return;
  const currentYear = new Date(now).getFullYear();
  await runFixturePipeline({ season: process.env.SEASON || currentYear });
  // In the off-season (Oct–Dec), also probe for next year's published AFL fixture on a slower
  // cadence so tipping and pre-season views show next year's Round 1 as soon as it drops.
  if (
    !process.env.SEASON &&
    new Date(now).getMonth() >= 9 &&
    now - lastNextSeasonFixtureRefreshAt >= NEXT_SEASON_FIXTURE_REFRESH_MS
  ) {
    lastNextSeasonFixtureRefreshAt = now;
    try {
      await runFixturePipeline({ season: currentYear + 1 });
    } catch (error) {
      console.warn(`Next-season (${currentYear + 1}) fixture not available yet:`, error);
    }
  }
  lastFixtureRefreshAt = now;
}

/**
 * How long one run lasts. Cloud Scheduler starts runs at 12:00 and 18:00 Melbourne time on match
 * days. A run ends as soon as it has nothing to wait for: no game starts in its first 6 hours, no
 * stats window is open and nothing it fetched failed. Otherwise the noon run ends after 6 hours, when
 * the evening run takes over. The evening run is the day's last, so it stays while a stats window is
 * open: a night game's stats can arrive after midnight. LAST_RUN_MAX_MS ends it whatever is open. It
 * leaves an hour for the pass in progress (at most two fixture reads, a stats fetch, a results fetch
 * and a season sweep, 50 minutes) before the job's 12-hour task timeout, which would kill the run,
 * retry it and mark it failed.
 */
const RUN_MS = 6 * 60 * 60 * 1000;
const LAST_RUN_MAX_MS = 11 * 60 * 60 * 1000;
const LAST_RUN_FROM_HOUR = 17;

function isLastRunOfDay(startedAt: number): boolean {
  const hour = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Melbourne',
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(startedAt);
  return Number(hour) >= LAST_RUN_FROM_HOUR;
}

/**
 * Main guard loop. Returns when the run is over. Throws if no pass of it could read the fixture, the
 * stats window and the matches without stats or a result, or if a match it tried to fetch never
 * succeeded, so that a run which did nothing, or lost a match, is not reported as a success.
 */
async function runGuardLoop(): Promise<void> {
  console.log('🚀 Starting Live Guard (PostgreSQL)...');
  getFixtureStore();
  const startedAt = Date.now();
  const lastRun = isLastRunOfDay(startedAt);
  const maxRunMs = lastRun ? LAST_RUN_MAX_MS : RUN_MS;
  const stats: FetchAttempts = { nextAttemptAt: new Map(), failed: new Set() };
  const results: FetchAttempts = { nextAttemptAt: new Map(), failed: new Set() };
  let everChecked = false;
  let nextSweepAt = lastRun && isSweepDay(startedAt) ? startedAt : Infinity;
  let sweepFailed = false;

  while (Date.now() - startedAt < maxRunMs) {
    try {
      try {
        await refreshFixtureIfDue();
      } catch (error) {
        console.error('Fixture refresh failed; skipping this cycle:', error);
        await sleep(60000, 30000);
        continue;
      }

      const isLive = await isLiveWindow();
      const fetchedStats = await refreshStatsIfDue(stats, lastRun);
      const fetchedResults = await refreshResultsIfDue(results, lastRun);
      everChecked = true;

      if (isLive) {
        await sleep(30000, 15000); // 30-45s with jitter
        continue;
      }

      const now = Date.now();
      if (now >= nextSweepAt && (await gameStartsBetween(now - RESULTS_SWEEP_WINDOW_MS, now))) {
        try {
          await runResultPipeline({
            season: seasonAt(now),
            timeoutMs: RESULTS_FULL_SWEEP_TIMEOUT_MS,
          });
          nextSweepAt = Infinity;
          sweepFailed = false;
        } catch (error) {
          nextSweepAt = now + RESULTS_SWEEP_RETRY_MS;
          sweepFailed = true;
          console.error('AFL results sweep failed; nothing was written:', error);
        }
      }
      // A failure keeps the run alive for its retry, and a fetch may have left more matches due. A
      // game that started after the last fixture refresh still reads as scheduled, not live.
      const waiting =
        fetchedStats ||
        fetchedResults ||
        sweepFailed ||
        stats.failed.size > 0 ||
        results.failed.size > 0 ||
        (await gameStartsBetween(lastFixtureRefreshAt, startedAt + RUN_MS));
      if (!waiting || Date.now() - startedAt >= RUN_MS) break;
      await sleep(60000, 30000); // 60-90s
    } catch (error) {
      console.error('Guard loop error:', error);
      await sleep(30000, 15000); // Sleep on error
    }
  }
  if (!everChecked) {
    throw new Error('The run ended without one successful fixture refresh and window check');
  }
  const lost = [
    ['Player stats', stats.failed] as const,
    ['AFL results', results.failed] as const,
  ].filter(([, failed]) => failed.size > 0);
  if (lost.length > 0) {
    throw new Error(
      lost
        .map(([what, failed]) => `${what} could not be stored for ${[...failed].join(', ')}`)
        .join('; ')
    );
  }
  console.log('🏁 Run finished.');
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n🛑 Received SIGINT, shutting down gracefully...');
  void closePool().finally(() => process.exit(0));
});

process.on('SIGTERM', () => {
  console.log('\n🛑 Received SIGTERM, shutting down gracefully...');
  void closePool().finally(() => process.exit(0));
});

/** The guard loop, with live scores kept beside it for as long as it runs. */
async function run(): Promise<void> {
  getFixtureStore();
  const stopLive = sharedPool
    ? [
        startLiveScores({ store: pgLiveScoreStore(sharedPool) }),
        startLiveStats({ store: pgLiveStatsStore(sharedPool) }),
      ]
    : [];
  try {
    await runGuardLoop();
  } finally {
    await Promise.all(stopLive.map((stop) => stop()));
  }
}

if (require.main === module) {
  run().then(
    () => closePool().finally(() => process.exit(0)),
    (error) => {
      console.error('Fatal error in guard loop:', error);
      void closePool().finally(() => process.exit(1));
    }
  );
}

export { isLiveWindow, refreshFixtureIfDue, refreshResultsIfDue, refreshStatsIfDue, runGuardLoop };
