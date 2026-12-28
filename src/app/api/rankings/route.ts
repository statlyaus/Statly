import { type NextRequest, NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { isActivePrismaMembership } from '@/server/leagues/membership';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';
import {
  isSelectableFantasyCategory,
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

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
    const leagueId = (searchParams.get('leagueId') ?? searchParams.get('league'))?.trim() || null;

    let categories: FantasyCategoryKey[] | undefined;
    let categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>> | undefined;

    if (leagueId) {
      const userId = await getAuthenticatedUserId(request);
      if (!userId) {
        return NextResponse.json(
          { success: false, error: 'Sign in to load league category rankings' },
          { status: 401, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const membership = await prisma.leagueMember.findFirst({
        where: { leagueId, userId },
        select: {
          isActive: true,
          status: true,
          league: {
            select: {
              id: true,
              name: true,
              categoriesJson: true,
              settings: { select: { categoryDirectionsJson: true } },
            },
          },
        },
      });

      if (!membership || !isActivePrismaMembership(membership)) {
        return NextResponse.json(
          { success: false, error: 'You do not have access to this league' },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const selectable = normalizeFantasyCategoryKeys(
        membership.league.categoriesJson,
        REAL_DATA_NINE_CATEGORY_PRESET
      ).filter(isSelectableFantasyCategory);
      categories = selectable.length > 0 ? selectable : [...REAL_DATA_NINE_CATEGORY_PRESET];
      categoryDirections = normalizeCategoryDirections(
        categories,
        membership.league.settings?.categoryDirectionsJson
      );
    }

    const response = await getCategoryRankings({
      season: parsedSeason > 0 ? parsedSeason : await resolveCurrentStatsSeason(),
      period: searchParams.get('period') || 'season',
      position: searchParams.get('position'),
      sortBy: searchParams.get('sortBy') || 'overall',
      sortDirection: searchParams.get('sortDirection') || 'desc',
      limit: parseNonNegativeInt(searchParams.get('limit'), 0),
      search: searchParams.get('search'),
      ...(categories ? { categories, categoryDirections } : {}),
    });

    return NextResponse.json(
      {
        success: true,
        data: response,
        timestamp: new Date().toISOString(),
      },
      {
        headers: {
          'Cache-Control': leagueId
            ? 'private, no-store'
            : `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}`,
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
