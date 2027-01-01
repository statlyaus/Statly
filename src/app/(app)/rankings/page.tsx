import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';

export const metadata: Metadata = { title: 'Rankings' };

import NineCategoryRankingsTable from '@/components/rankings/NineCategoryRankingsTable';
import {
  buildRankingsHref,
  normalizeRankingsWindow,
  RANKINGS_WINDOW_OPTIONS,
  type RankingsWindow,
} from '@/components/rankings/rankingsWorkbenchModel';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { isActivePrismaMembership } from '@/server/leagues/membership';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { getCategoryRankings, listRankedSeasons } from '@/server/rankings/getCategoryRankings';
import {
  isSelectableFantasyCategory,
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

interface MemberLeagueCategoryConfig {
  id: string;
  name: string;
  categories: FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
}

// Same five-minute freshness the rankings API advertises to the CDN.
// The cached read rejects when it fails, and a rejection is never cached.
const getCachedRankingsSeasons = unstable_cache(
  async () => listRankedSeasons(),
  ['rankings:seasons:v2'],
  {
    revalidate: 300,
  }
);

/** Null when the list could not be read: the page still ranks the current season, and says so. */
async function getRankingsSeasons(): Promise<number[] | null> {
  try {
    return await getCachedRankingsSeasons();
  } catch (error) {
    logger.warn('Rankings season list could not be read; showing the current season only', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

const getSeasonRankings = unstable_cache(
  async (season: number, period: RankingsWindow) => getCategoryRankings({ season, period }),
  // v3: includes recency window (`season`, `last3`, `last5`, `last10`) in the public cache key.
  ['rankings:by-season:v3'],
  { revalidate: 300 }
);

async function getOptionalViewerUserId(): Promise<string | null> {
  try {
    return await getAuthenticatedUserIdFromServerContext();
  } catch {
    return null;
  }
}

async function loadMemberLeagueCategoryConfigs(
  userId: string
): Promise<MemberLeagueCategoryConfig[]> {
  try {
    const memberships = await prisma.leagueMember.findMany({
      where: { userId },
      orderBy: { joinedAt: 'desc' },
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

    return memberships.filter(isActivePrismaMembership).map((membership) => {
      const selectable = normalizeFantasyCategoryKeys(
        membership.league.categoriesJson,
        REAL_DATA_NINE_CATEGORY_PRESET
      ).filter(isSelectableFantasyCategory);
      const categories = selectable.length > 0 ? selectable : [...REAL_DATA_NINE_CATEGORY_PRESET];
      return {
        id: membership.league.id,
        name: membership.league.name,
        categories,
        categoryDirections: normalizeCategoryDirections(
          categories,
          membership.league.settings?.categoryDirectionsJson
        ),
      };
    });
  } catch (error) {
    logger.warn('Member leagues could not be read for rankings; using standard categories', {
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

export default async function RankingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ season?: string; period?: string; league?: string }>;
} = {}) {
  const query = searchParams ? await searchParams : {};
  const [loadedSeasons, defaultSeason, viewerUserId] = await Promise.all([
    getRankingsSeasons(),
    resolveCurrentStatsSeason(),
    getOptionalViewerUserId(),
  ]);
  const seasons = loadedSeasons ?? [];
  const requestedSeason = Number(query.season);
  const season = seasons.includes(requestedSeason)
    ? requestedSeason
    : (seasons[0] ?? defaultSeason);
  const period = normalizeRankingsWindow(query.period);
  const windowLabel = RANKINGS_WINDOW_OPTIONS.find(({ value }) => value === period)?.label;

  const memberLeagues = viewerUserId ? await loadMemberLeagueCategoryConfigs(viewerUserId) : [];
  const selectedLeague = query.league
    ? (memberLeagues.find((league) => league.id === query.league) ?? null)
    : null;

  const categories = selectedLeague?.categories ?? REAL_DATA_NINE_CATEGORY_PRESET;

  const { players } = selectedLeague
    ? await getCategoryRankings({
        season,
        period,
        categories: selectedLeague.categories,
        categoryDirections: selectedLeague.categoryDirections,
      })
    : await getSeasonRankings(season, period);

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <NineCategoryRankingsTable
        intro={
          <header>
            <h1 className="heading-hub">Player rankings</h1>
            <p className="mt-3 max-w-md text-base text-muted-foreground max-md:text-sm">
              {period === 'season'
                ? `${season} season`
                : `${windowLabel} of each player’s ${season} season`}
              , ranked by total Z-score across{' '}
              {selectedLeague ? `the ${selectedLeague.name} categories` : 'nine stats'}. 0 is an
              average player.
            </p>
          </header>
        }
        notice={
          loadedSeasons === null ? (
            <div
              role="alert"
              className={alertStyles({
                tone: 'outage',
                className: 'm-4 flex flex-wrap items-center justify-between gap-3 p-4 text-sm',
              })}
            >
              <p>The list of seasons did not load, so only {season} is shown.</p>
              {/* A full load: a link to the page already open may not read it again. */}
              <a
                href={buildRankingsHref({
                  season:
                    Number.isFinite(requestedSeason) && requestedSeason > 0
                      ? requestedSeason
                      : null,
                  period,
                  leagueId: query.league ?? null,
                })}
                className={buttonStyles({ size: 'sm', className: 'max-sm:min-h-11' })}
              >
                Try again
              </a>
            </div>
          ) : null
        }
        players={players}
        seasons={seasons}
        season={season}
        period={period}
        categories={categories}
        categoryDirections={selectedLeague?.categoryDirections}
        leagueOptions={memberLeagues.map(({ id, name }) => ({ id, name }))}
        selectedLeagueId={selectedLeague?.id ?? null}
      />
    </div>
  );
}
