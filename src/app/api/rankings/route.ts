import { type NextRequest, NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';

export const runtime = 'nodejs';
const CACHE_SECONDS = 300; // 5 minutes cache

const checkRateLimit = withRateLimit(rateLimitConfigs.public);

function parseNonNegativeInt(raw: string | null, fallback = 0): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const rateLimit = await checkRateLimit(request);
  if (!rateLimit.success) {
    return NextResponse.json(rateLimit.body, {
      status: rateLimit.status,
      headers: rateLimit.headers,
    });
  }

  try {
    const { searchParams } = new URL(request.url);
    const parsedSeason = parseNonNegativeInt(searchParams.get('season'), 0);

    const response = await getCategoryRankings({
      season: parsedSeason > 0 ? parsedSeason : await resolveCurrentStatsSeason(),
      period: searchParams.get('period') || 'season',
      position: searchParams.get('position'),
      sortBy: searchParams.get('sortBy') || 'overall',
      sortDirection: searchParams.get('sortDirection') || 'desc',
      limit: parseNonNegativeInt(searchParams.get('limit'), 0),
      search: searchParams.get('search'),
    });

    return NextResponse.json(
      {
        success: true,
        data: response,
        timestamp: new Date().toISOString(),
      },
      {
        headers: {
          'Cache-Control': `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}`,
        },
      }
    );
  } catch (error) {
    logger.error('Failed to fetch rankings', error instanceof Error ? error : undefined, {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to fetch rankings',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
