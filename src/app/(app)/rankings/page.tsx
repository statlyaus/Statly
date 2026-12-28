import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';

export const metadata: Metadata = { title: 'Rankings' };

import NineCategoryRankingsTable from '@/components/rankings/NineCategoryRankingsTable';
import {
  buildRankingsHref,
  normalizeRankingsWindow,
  type RankingsWindow,
} from '@/components/rankings/rankingsWorkbenchModel';
import { STAT_TIERS } from '@/components/rankings/statTiers';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { isActivePrismaMembership } from '@/server/leagues/membership';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { listStatSeasons } from '@/server/players/playerPoolReadModel';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';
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
  async () => listStatSeasons(),
  ['rankings:seasons'],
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

  const memberLeagues = viewerUserId ? await loadMemberLeagueCategoryConfigs(viewerUserId) : [];
  const selectedLeague = query.league
    ? (memberLeagues.find((league) => league.id === query.league) ?? null)
    : null;

  const { players } = selectedLeague
    ? await getCategoryRankings({
        season,
        period,
        categories: selectedLeague.categories,
        categoryDirections: selectedLeague.categoryDirections,
      })
    : await getSeasonRankings(season, period);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <header className="mb-8">
        <h1 className="heading-page text-foreground mb-3">Player rankings</h1>
        <p className="text-lg text-muted-foreground">
          {selectedLeague
            ? `Player rankings across ${selectedLeague.name} categories`
            : 'Player rankings across the nine league categories'}
        </p>

        {/* Legend */}
        <div className="mt-4 p-4 bg-muted">
          <h2 className="text-sm font-medium text-foreground mb-2">Stat strength legend</h2>
          <div className="flex flex-wrap gap-4 text-xs">
            {STAT_TIERS.map(({ label, range, Icon, className, legendClassName }) => (
              <div key={label} className="flex items-center gap-1">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded ${legendClassName ?? className}`}
                >
                  <Icon aria-hidden="true" className="size-3.5" />
                  {label} ({range})
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Numbers show per-game averages over the games that reported the stat; a dash means the
            stat was not reported. Icons and colours indicate strength relative to league average
            (Z-score), adjusted for how many games the player has played.
          </p>
        </div>
      </header>

      {loadedSeasons === null ? (
        <div
          role="alert"
          className={alertStyles({
            tone: 'outage',
            className: 'mb-6 flex flex-wrap items-center justify-between gap-3 p-4 text-sm',
          })}
        >
          <p>The list of seasons did not load, so only {season} is shown.</p>
          {/* A full load: a link to the page already open may not read it again. */}
          <a
            href={buildRankingsHref({
              season:
                Number.isFinite(requestedSeason) && requestedSeason > 0 ? requestedSeason : null,
              period,
              leagueId: query.league ?? null,
            })}
            className={buttonStyles({ size: 'sm', className: 'max-sm:min-h-11' })}
          >
            Try again
          </a>
        </div>
      ) : null}

      {/* Rankings table */}
      <NineCategoryRankingsTable
        players={players}
        seasons={seasons}
        season={season}
        period={period}
        categories={selectedLeague ? selectedLeague.categories : REAL_DATA_NINE_CATEGORY_PRESET}
        categoryDirections={selectedLeague?.categoryDirections}
        leagueOptions={memberLeagues.map(({ id, name }) => ({ id, name }))}
        selectedLeagueId={selectedLeague?.id ?? null}
      />
    </div>
  );
}
