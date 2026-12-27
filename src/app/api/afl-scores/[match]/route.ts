export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';

import { matchUidFromSlug } from '@/components/aflFixture/fixtureLinks';
import { commonErrors } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { loadScoreTimeline } from '@/server/aflFixture/loadScoreTimeline';

/** How one match's score has moved, for its open pages. Public, and shared from the CDN as the scores are. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ match: string }> }
): Promise<NextResponse> {
  const matchUid = matchUidFromSlug((await params).match);
  if (matchUid === null) return commonErrors.notFound('No such match');
  try {
    return NextResponse.json(await loadScoreTimeline(matchUid), {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=20' },
    });
  } catch (error) {
    logger.error('An AFL score graph could not be read', error as Error);
    return commonErrors.serviceUnavailable(
      'The score graph is unavailable. Try again in a minute.'
    );
  }
}
