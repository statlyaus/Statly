import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isCronOrSchedulerAuthorized } from '@/lib/cronAuth';
import { logger } from '@/lib/logger';
import { sendDueDraftReminders } from '@/server/draft/draftReminders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

// Called hourly by netlify/functions/cron-reminders.mts; posts due draft reminders to league Activity.
export async function GET(request: NextRequest) {
  if (!(await isCronOrSchedulerAuthorized(request))) {
    logger.warn('Unauthorized cron request', { route: '/api/cron/reminders' });
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401, headers: NO_STORE }
    );
  }

  try {
    const run = await sendDueDraftReminders();
    if (run.sent.length > 0) {
      logger.info('Draft reminders posted', { sent: run.sent.length });
    }
    // A failed league makes the run fail, so the scheduler records it instead of a silent success.
    if (run.failedLeagueIds.length > 0) {
      return NextResponse.json(
        { ok: false, ...run, checkedAt: new Date().toISOString() },
        { status: 500, headers: NO_STORE }
      );
    }
    return NextResponse.json(
      { ok: true, ...run, checkedAt: new Date().toISOString() },
      { headers: NO_STORE }
    );
  } catch (error) {
    logger.error('Failed to send draft reminders', {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { ok: false, error: 'Failed to send draft reminders' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
