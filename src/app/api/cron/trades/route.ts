import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isCronOrSchedulerAuthorized } from '@/lib/cronAuth';
import { logger } from '@/lib/logger';
import { processDueLeagueTrades } from '@/server/leagues/trades/tradeService';
import { notifyTradeOutcomeEmail } from '@/server/notifications/fantasyEmailEvents';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!(await isCronOrSchedulerAuthorized(request))) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const processed = await processDueLeagueTrades(new Date(), undefined, {
      onSettled: ({ leagueId, threadId, status, version }) =>
        notifyTradeOutcomeEmail({
          leagueId,
          tradeId: threadId,
          status,
          version,
          actorUserId: null,
          action: null,
        }),
    });
    return NextResponse.json(
      { ok: true, processed, processedAt: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    logger.error('Failed to process due league trades', {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { ok: false, error: 'Failed to process due league trades' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
