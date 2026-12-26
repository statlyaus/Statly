export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';

import { commonErrors } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { loadRecentScores } from '@/server/aflFixture/loadFixture';

/**
 * AFL scores for the matches that started in the last two days. Public and the same for everyone, so the
 * CDN answers most readers: the database sees about one read every 20 seconds during a match.
 */
export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json(
      { scores: await loadRecentScores() },
      { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=20' } }
    );
  } catch (error) {
    logger.error('AFL scores could not be read', error as Error);
    return commonErrors.serviceUnavailable('AFL scores are unavailable. Try again in a minute.');
  }
}
