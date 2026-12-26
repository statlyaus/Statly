import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isCronOrSchedulerAuthorized } from '@/lib/cronAuth';
import { logger } from '@/lib/logger';
import { startDraftWorkerIfNeeded } from '@/server/draft/draftWorkerSwitch';
import { draftStartReconciler } from '@/server/draft/services/DraftStartReconciler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

// Called every 5 minutes by Cloud Scheduler: starts the draft worker when a draft needs one.
export async function POST(request: NextRequest) {
  if (!(await isCronOrSchedulerAuthorized(request))) {
    logger.warn('Unauthorized cron request', { route: '/api/cron/draft-worker' });
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401, headers: NO_STORE }
    );
  }

  try {
    const worker = await startDraftWorkerIfNeeded();
    // A league with too few teams never starts the worker, so this pass is what tells it why its
    // draft did not start. It also starts a due draft while a new worker is still coming up.
    const starts =
      worker === 'off' ? null : await draftStartReconciler.reconcileDueDrafts({ horizonMs: 0 });
    return NextResponse.json({ ok: true, worker, starts }, { headers: NO_STORE });
  } catch (error) {
    logger.error('Failed to check the draft worker', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to check the draft worker' },
      { status: 500, headers: NO_STORE }
    );
  }
}
