import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { loadWaiverPage } from '@/server/waivers/waiverPage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Claims, balances and activity change with every claim, so a browser must never reuse a response.
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: leagueId } = await params;
  const userId = await getAuthenticatedUserId(req);

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const page = await loadWaiverPage({ leagueId, userId, query: new URL(req.url).searchParams });
    if (!page) return NextResponse.json({ error: 'League membership required' }, { status: 403 });
    return NextResponse.json(page, { status: 200, headers: NO_STORE });
  } catch (error) {
    logger.error('Failed to load league waivers', {
      leagueId,
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ error: 'Failed to load waiver data' }, { status: 500 });
  }
}
