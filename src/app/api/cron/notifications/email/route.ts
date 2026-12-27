import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isCronOrSchedulerAuthorized } from '@/lib/cronAuth';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { dispatchPendingEmailNotifications } from '@/server/notifications/emailDispatcher';
import {
  checkPushReceipts,
  dispatchPendingPushNotifications,
} from '@/server/notifications/pushDispatcher';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Runs one step of the schedule. A step that fails is logged and answers null. */
async function runStep<T>(name: string, step: () => Promise<T>): Promise<T | null> {
  try {
    return await step();
  } catch (error) {
    logger.error(`Failed to ${name}`, {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/** Sends queued emails, then queued phone notifications, so one being down never stops the other. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!(await isCronOrSchedulerAuthorized(request))) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const email = await runStep('dispatch pending email notifications', () =>
    dispatchPendingEmailNotifications(prisma)
  );
  const push = await runStep('dispatch pending phone notifications', () =>
    dispatchPendingPushNotifications(prisma)
  );
  const pushReceipts = await runStep('check phone notification receipts', () =>
    checkPushReceipts(prisma)
  );

  if (!email || !push || !pushReceipts) {
    return NextResponse.json(
      { ok: false, error: 'Failed to dispatch pending notifications', email, push, pushReceipts },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  return NextResponse.json(
    { ok: true, ...email, push, pushReceipts, processedAt: new Date().toISOString() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return GET(request);
}
