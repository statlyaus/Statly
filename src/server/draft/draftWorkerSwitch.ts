import { randomUUID } from 'node:crypto';

import { DraftStatus } from '@prisma/client';

import { SCHEDULED_DRAFT_LATE_START_WINDOW_MS } from '@/lib/constants/draft';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { MIN_LEAGUE_TEAMS } from '@/server/leagues/leagueCapacity';
import { getRedisConnection } from '@/server/realtime/scalableConnection';

/**
 * The draft worker costs money for as long as it runs, so in production it is a Cloud Run job that
 * runs only while a draft needs it. The web app starts the job; the worker stops itself
 * (enhancedDraftWorker.ts). Both ask `findDraftsNeedingWorker`, so they cannot disagree.
 */

const MINUTE_MS = 60 * 1000;

/** How long before its start time a scheduled draft needs the worker. The lobby opens at 5 minutes. */
export const DRAFT_WORKER_LEAD_MS = 15 * MINUTE_MS;

/**
 * A live draft whose clock ran out this long ago is abandoned or broken. A worker makes an overdue
 * pick within seconds, so waiting any longer would only cost money. The next pick sets a new
 * deadline, and the draft counts again.
 */
export const DRAFT_WORKER_STALLED_MS = 60 * MINUTE_MS;

/** Held while a worker runs, and from the moment one is asked to start. */
export const DRAFT_WORKER_LEASE_KEY = 'draft:worker:running';
const RUNNING_LEASE_MS = 2 * MINUTE_MS;
// Longer than a cold start, so a second check does not start a second worker.
const STARTING_LEASE_MS = 3 * MINUTE_MS;

const GOOGLE_REQUEST_TIMEOUT_MS = 5 * 1000;
const METADATA_TOKEN_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

/** `off` means this deployment has no job to start (local development, tests, a hand-run worker). */
export type DraftWorkerSwitchResult = 'off' | 'not-needed' | 'running' | 'started';

/** The drafts that need a worker now: live ones, and scheduled ones about to start. */
export async function findDraftsNeedingWorker(now = new Date()): Promise<string[]> {
  const nowMs = now.getTime();
  const [live, scheduled] = await Promise.all([
    prisma.draft.findMany({
      where: {
        status: DraftStatus.LIVE,
        pickDeadlineAt: {
          gte: new Date(nowMs - DRAFT_WORKER_STALLED_MS),
          lte: new Date(nowMs + DRAFT_WORKER_LEAD_MS),
        },
      },
      select: { id: true },
    }),
    prisma.draft.findMany({
      where: {
        status: DraftStatus.SCHEDULED,
        league: {
          settings: {
            startAt: {
              gte: new Date(nowMs - SCHEDULED_DRAFT_LATE_START_WINDOW_MS),
              lte: new Date(nowMs + DRAFT_WORKER_LEAD_MS),
            },
          },
        },
      },
      select: { id: true, _count: { select: { orders: true } } },
    }),
  ]);
  // startDraft refuses a draft with fewer teams than this.
  const startable = scheduled.filter((draft) => draft._count.orders >= MIN_LEAGUE_TEAMS);
  return [...live, ...startable].map((draft) => draft.id);
}

// Only the holder lets go, so a worker that is stopping cannot delete a new worker's claim.
const RELEASE_LEASE_SCRIPT = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  end
  return 0
`;

/** Called by a running worker on every tick. */
export async function holdDraftWorkerLease(workerId: string): Promise<void> {
  await getRedisConnection().set(DRAFT_WORKER_LEASE_KEY, workerId, 'PX', RUNNING_LEASE_MS);
}

export async function releaseDraftWorkerLease(holder: string): Promise<void> {
  await getRedisConnection().eval(RELEASE_LEASE_SCRIPT, 1, DRAFT_WORKER_LEASE_KEY, holder);
}

async function runCloudRunJob(job: string): Promise<void> {
  const tokenResponse = await fetch(METADATA_TOKEN_URL, {
    headers: { 'Metadata-Flavor': 'Google' },
    cache: 'no-store',
    signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS),
  });
  if (!tokenResponse.ok) {
    throw new Error(`Google metadata server answered ${tokenResponse.status}`);
  }
  const { access_token: accessToken } = (await tokenResponse.json()) as { access_token?: string };
  if (!accessToken) throw new Error('Google metadata server returned no access token');

  const response = await fetch(`https://run.googleapis.com/v2/${job}:run`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: '{}',
    cache: 'no-store',
    signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Cloud Run answered ${response.status} when asked to start the draft worker`);
  }
}

/**
 * Starts the worker unless one is running or starting. Two workers at once are safe (every start
 * and pick is fenced in Prisma), so the lease only saves money.
 */
async function startDraftWorker(job: string): Promise<'running' | 'started'> {
  const claim = `starting:${randomUUID()}`;
  const claimed = await getRedisConnection().set(
    DRAFT_WORKER_LEASE_KEY,
    claim,
    'PX',
    STARTING_LEASE_MS,
    'NX'
  );
  if (claimed !== 'OK') return 'running';
  try {
    await runCloudRunJob(job);
  } catch (error) {
    // Let the next check try again now rather than after the lease expires.
    await releaseDraftWorkerLease(claim).catch(() => undefined);
    throw error;
  }
  logger.info('Started the draft worker');
  return 'started';
}

function configuredJob(): string | undefined {
  return process.env.DRAFT_WORKER_JOB?.trim() || undefined;
}

/** The five-minute check (/api/cron/draft-worker). */
export async function startDraftWorkerIfNeeded(now = new Date()): Promise<DraftWorkerSwitchResult> {
  const job = configuredJob();
  if (!job) return 'off';
  if ((await findDraftsNeedingWorker(now)).length === 0) return 'not-needed';
  return startDraftWorker(job);
}

/**
 * For a draft whose clock somebody has just set going by hand (Start, Resume, or a pick made because
 * no worker made it), so it does not wait for the next check. Never throws: the change is already
 * saved, and the check retries.
 */
export async function wakeDraftWorker(
  draftId: string,
  pickDeadlineAt?: string | Date | null
): Promise<void> {
  const job = configuredJob();
  if (!job) return;
  if (pickDeadlineAt) {
    const deadlineMs =
      pickDeadlineAt instanceof Date ? pickDeadlineAt.getTime() : Date.parse(pickDeadlineAt);
    if (Number.isFinite(deadlineMs) && deadlineMs - Date.now() > DRAFT_WORKER_LEAD_MS) {
      return;
    }
  }
  try {
    await startDraftWorker(job);
  } catch (error) {
    logger.error('Failed to start the draft worker', error, { draftId });
  }
}
