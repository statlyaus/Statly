import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isCronOrSchedulerAuthorized } from '@/lib/cronAuth';
import { logger } from '@/lib/logger';
import { sendDueDraftReminders } from '@/server/draft/draftReminders';
import { sendDueLineupReminders } from '@/server/leagues/lineupReminders';
import { queueDueTipReminders } from '@/server/tipping/tipReminders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Queues tip reminder emails. A failure is logged and answers null, so draft reminders still go. */
async function queueTipReminders(): Promise<{ queued: number } | null> {
  try {
    return await queueDueTipReminders();
  } catch (error) {
    logger.error('Failed to queue tip reminders', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

// Called hourly by Cloud Scheduler: draft reminders, lineups that need a change before they lock, and
// tip reminder emails.
export async function GET(request: NextRequest) {
  if (!(await isCronOrSchedulerAuthorized(request))) {
    logger.warn('Unauthorized cron request', { route: '/api/cron/reminders' });
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401, headers: NO_STORE }
    );
  }

  const tips = await queueTipReminders();
  try {
    const run = await sendDueDraftReminders();
    if (run.sent.length > 0) {
      logger.info('Draft reminders posted', { sent: run.sent.length });
    }
    const lineups = await sendDueLineupReminders();
    if (lineups.coachesDue > 0) {
      logger.info('Lineup reminders checked', { coachesDue: lineups.coachesDue });
    }
    // A failed league or tip reminder makes the run fail, so the scheduler records it instead of a silent success.
    if (run.failedLeagueIds.length > 0 || lineups.failedLeagueIds.length > 0 || !tips) {
      return NextResponse.json(
        { ok: false, ...run, lineups, tips, checkedAt: new Date().toISOString() },
        { status: 500, headers: NO_STORE }
      );
    }
    return NextResponse.json(
      { ok: true, ...run, lineups, tips, checkedAt: new Date().toISOString() },
      { headers: NO_STORE }
    );
  } catch (error) {
    logger.error('Failed to send reminders', {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { ok: false, error: 'Failed to send reminders' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
