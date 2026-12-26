import 'dotenv/config';
import { Pool } from 'pg';

import { runFetchPipeline, runFixturePipeline, runResultPipeline } from './fetchPipeline';
import { FINAL_STATS_WINDOW_MS, statsWindowOpen } from './fixtureIngest';
import { pgFixtureStore, type FixtureStore } from './fixtureStore';
import { pgLiveScoreStore } from './liveScoreStore';
import { startLiveScores } from './liveScores';
import {
  dueResultRefresh,
  fullSweepTimerDue,
  RESULTS_FULL_SWEEP_TIMEOUT_MS,
  RESULTS_LAST_MATCHES,
  RESULTS_SWEEP_WINDOW_MS,
} from './resultRefresh';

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
 * Whether the stats pipeline should run: a game is in progress, or a game that started recently has
 * just turned final (see statsWindowOpen). Games that started before the window are not read. Throws
 * when PostgreSQL cannot be read: "unknown" must not look like "no game", which can end the run.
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

/**
 * Run one fetch/upsert cycle using R script + Node processor
 */
async function runFetchCycle(): Promise<void> {
  console.log('🔄 Starting fetch cycle...');

  await runFetchPipeline({
    season: process.env.SEASON || new Date().getFullYear(),
    round: process.env.ROUND || undefined,
  });

  console.log('✅ Fetch cycle completed successfully');
}

// Results are posted once a game ends; NFR-3 (#1290) wants them within 2 hours. In a live window the
// latest two rounds are re-read every 10 minutes; outside one the whole season is swept every 6
// hours, so a Footywire correction to an older game is ingested too (#1315). See ./resultRefresh.ts.
let lastResultsRefreshAt = 0;
let lastResultsFullSweepAt = 0;

/**
 * Store AFL match results in PostgreSQL when a refresh is due (./resultRefresh.ts). A failure writes
 * nothing and waits for the next attempt like a success does, so a broken run never re-reads
 * Footywire every cycle; it never blocks stats.
 */
async function refreshResultsIfDue({
  now = Date.now(),
  live,
}: {
  now?: number;
  live: boolean;
}): Promise<void> {
  const due = dueResultRefresh({
    now,
    live,
    lastRecentAt: lastResultsRefreshAt,
    lastFullSweepAt: lastResultsFullSweepAt,
    // Off live, the fixture window check runs only once the sweep timer is due.
    gameStartedWithinWindow:
      live ||
      (fullSweepTimerDue({ now, lastFullSweepAt: lastResultsFullSweepAt }) &&
        (await gameStartedSince(now - RESULTS_SWEEP_WINDOW_MS, now))),
  });
  if (!due) return;
  lastResultsRefreshAt = now;
  if (due === 'full') lastResultsFullSweepAt = now;
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set; AFL match results are not stored');
  }
  await runResultPipeline({
    season: process.env.SEASON || new Date().getFullYear(),
    ...(due === 'recent'
      ? { lastMatches: RESULTS_LAST_MATCHES }
      : { timeoutMs: RESULTS_FULL_SWEEP_TIMEOUT_MS }),
  });
}

/** Whether any fixture game started between `sinceMs` and `nowMs`. */
async function gameStartedSince(sinceMs: number, nowMs: number): Promise<boolean> {
  return getFixtureStore().hasGameStartedSince(
    new Date(sinceMs).toISOString(),
    new Date(nowMs).toISOString()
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

/**
 * Refresh PostgreSQL `AflMatch` from the Footywire fixture when it is older than
 * FIXTURE_REFRESH_MS. Match status (scheduled, in_progress, final) comes from this refresh, so a
 * failure is thrown: the caller skips the stats cycle rather than gating on stale statuses.
 */
async function refreshFixtureIfDue(now = Date.now()): Promise<void> {
  if (now - lastFixtureRefreshAt < FIXTURE_REFRESH_MS) return;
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
 * days. The noon run ends after 6 hours, when the evening run takes over. The evening run is the
 * day's last, so it stays while a stats window is open: a night game's stats can arrive after
 * midnight. LAST_RUN_MAX_MS ends it whatever is open. It leaves an hour for the pass in progress (at
 * most two fixture reads and a season sweep, 40 minutes) before the job's 12-hour task timeout,
 * which would kill the run, retry it and mark it failed.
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
 * Main guard loop. Returns when the run is over, and throws if no pass of it could read both the
 * fixture and the stats window, so that a run which did nothing is not reported as a success.
 */
async function runGuardLoop(): Promise<void> {
  console.log('🚀 Starting Live Guard (PostgreSQL)...');
  getFixtureStore();
  const startedAt = Date.now();
  const maxRunMs = isLastRunOfDay(startedAt) ? LAST_RUN_MAX_MS : RUN_MS;
  let everChecked = false;
  let liveFetchAttempts = 0;
  let liveFetchSuccesses = 0;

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
      everChecked = true;

      if (!isLive) {
        try {
          await refreshResultsIfDue({ live: false });
        } catch (error) {
          console.error('AFL results sweep failed; nothing was written:', error);
        }
        if (Date.now() - startedAt >= RUN_MS) {
          if (liveFetchAttempts > 0 && liveFetchSuccesses === 0) {
            throw new Error(
              `All ${liveFetchAttempts} live stats fetch cycles failed during this run`
            );
          }
          console.log('🏁 Run finished: no game needs stats.');
          return;
        }
        // No live matches - longer sleep
        await sleep(60000, 30000); // 60-90s
        continue;
      }

      // Live matches found - run fetch cycle
      liveFetchAttempts += 1;
      try {
        await runFetchCycle();
        liveFetchSuccesses += 1;
      } catch (error) {
        console.error('Fetch cycle failed:', error);
      }

      try {
        await refreshResultsIfDue({ live: true });
      } catch (error) {
        console.error('AFL results ingest failed; nothing was written:', error);
      }

      // Sleep between live cycles
      await sleep(30000, 15000); // 30-45s with jitter
    } catch (error) {
      console.error('Guard loop error:', error);
      await sleep(30000, 15000); // Sleep on error
    }
  }
  if (!everChecked) {
    throw new Error('The run ended without one successful fixture refresh and window check');
  }
  if (liveFetchAttempts > 0 && liveFetchSuccesses === 0) {
    throw new Error(`All ${liveFetchAttempts} live stats fetch cycles failed during this run`);
  }
  console.log('🏁 Run finished: time limit reached.');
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
  const stopLiveScores = sharedPool
    ? startLiveScores({ store: pgLiveScoreStore(sharedPool) })
    : async () => undefined;
  try {
    await runGuardLoop();
  } finally {
    await stopLiveScores();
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

export { isLiveWindow, refreshFixtureIfDue, refreshResultsIfDue, runFetchCycle, runGuardLoop };
