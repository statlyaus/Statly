import type { NextRequest } from 'next/server';
import { successResponse, errorResponse } from '@/lib/apiResponse';
import { normalizeDraftPositionLimits } from '@/lib/draftSettings';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { prisma } from '@/lib/prisma';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { getDraftMembershipAccess } from '@/server/leagues/membership';
import {
  buildAvailableDraftPlayer,
  buildMultiSeasonPlayerSummaries,
  calculateStatlyZScores,
  loadDraftStatSeasonOptions,
  loadDraftPlayerStatsLookup,
  loadRecentDraftSeasonLookups,
  parseSelectedCategories,
  type DraftPlayerStatsLookup,
} from '@/server/draft/readModels/draftPlayerReadModel';
import { loadLatestMatchedInjuriesWithMeta } from '@/server/leagues/leaguePlayerResearchReadModel';
import {
  loadDraftPoolIntelligence,
  resolveClubByeRounds,
} from '@/server/players/draftPoolIntelligence';
import { getLeagueDraftOperationalReadiness } from '@/server/draft/services/DraftReadinessService';
import { z } from 'zod';
import { createHash } from 'crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Allowed AFL positions for validation
const VALID_POSITIONS = ['DEF', 'MID', 'FWD', 'RUC'] as const;

// Large enough for the whole pool in one response: every page costs a full-pool calculation, and a
// pick made between two offset pages would drop a player from the list.
const MAX_PAGE_SIZE = 1000;

// GET /api/drafts/[id]/players
// Paginated available players for a draft with filtering
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const access = await getDraftMembershipAccess(id, userId);
    if (!access.isMember) {
      return errorResponse('Draft access required', 403);
    }

    if (!id || typeof id !== 'string' || id.length < 10) {
      return errorResponse('Invalid draft id', 400);
    }

    const url = new URL(request.url);
    const queryObj = Object.fromEntries(url.searchParams.entries());
    const QuerySchema = z.object({
      q: z.string().trim().min(1).max(100).optional(),
      position: z.enum(VALID_POSITIONS).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
      statSeason: z.coerce.number().int().min(2000).max(2100).optional(),
      updatedSince: z.string().datetime().optional(),
    });

    const parsedQuery = QuerySchema.safeParse(queryObj);
    if (!parsedQuery.success) {
      const issues = parsedQuery.error.issues.map((i) => ({
        path: i.path.join('.'),
        code: i.code,
        message: i.message,
      }));
      logger.warn('Invalid draft players query parameters', {
        draftId: id,
        query: queryObj,
        issues,
      });
      return errorResponse('Invalid query parameters', 400, 'BAD_REQUEST', {
        query: queryObj,
        issues,
      });
    }
    const { q, position, page, pageSize, statSeason, updatedSince } = parsedQuery.data;

    const skip = (page - 1) * pageSize;

    // Compute lastUpdated using latest pick in this draft and draft lifecycle timestamps
    const [latestPick, draftMeta] = await Promise.all([
      prisma.pick.findFirst({
        where: { draftId: id },
        select: { madeAt: true },
        orderBy: { madeAt: 'desc' },
      }),
      prisma.draft.findUnique({
        where: { id },
        select: {
          createdAt: true,
          startedAt: true,
          completedAt: true,
          leagueId: true,
          season: { select: { year: true } },
          league: {
            select: {
              categoriesJson: true,
              settings: { select: { categoryDirectionsJson: true, positionLimitsJson: true } },
            },
          },
        },
      }),
    ]);

    if (!draftMeta) {
      return errorResponse('Draft not found', 404);
    }

    const selectedCategories = parseSelectedCategories(draftMeta.league?.categoriesJson);
    const categoryDirections = normalizeCategoryDirections(
      selectedCategories,
      draftMeta.league?.settings?.categoryDirectionsJson
    );
    const [statSeasonOptions, draftReadiness, injuriesMeta, latestSeasonStatCalculatedAt] =
      await Promise.all([
        loadDraftStatSeasonOptions(statSeason),
        getLeagueDraftOperationalReadiness(prisma, {
          leagueId: draftMeta.leagueId,
        }),
        loadLatestMatchedInjuriesWithMeta(),
        (async (): Promise<Date | null> => {
          const finder = (
            prisma as unknown as {
              playerSeasonStat?: { findFirst?: (...args: unknown[]) => Promise<unknown> };
            }
          ).playerSeasonStat?.findFirst;
          if (typeof finder !== 'function') return null;
          try {
            const row = (await finder({
              orderBy: { calculatedAt: 'desc' },
              select: { calculatedAt: true },
            })) as { calculatedAt?: Date | string | null } | null;
            if (row?.calculatedAt instanceof Date) return row.calculatedAt;
            if (
              typeof row?.calculatedAt === 'string' &&
              !Number.isNaN(Date.parse(row.calculatedAt))
            ) {
              return new Date(row.calculatedAt);
            }
            return null;
          } catch {
            return null;
          }
        })(),
      ]);

    const nameFilter = q ? { contains: q } : undefined;

    // Relational anti-join to exclude players already picked in this draft
    const availablePlayerWhere = {
      active: true,
      picks: { none: { draftId: id } },
    } as const;
    const where = {
      ...availablePlayerWhere,
      ...(position ? { position } : {}),
      ...(nameFilter ? { name: nameFilter } : {}),
    } as const;

    const isFiltered = Boolean(q || position);
    const [filteredPlayers, availablePlayersForStatlyZ, poolIntelligence, draftedPlayersRaw] =
      await Promise.all([
        isFiltered
          ? prisma.player.findMany({
              where,
              orderBy: [{ position: 'asc' }, { name: 'asc' }],
              skip,
              take: pageSize + 1, // over-fetch by one to determine hasMore without a separate count
            })
          : null,
        prisma.player.findMany({
          where: availablePlayerWhere,
          orderBy: [{ position: 'asc' }, { name: 'asc' }],
        }),
        loadDraftPoolIntelligence({
          statsSeason: statSeasonOptions.selectedSeason,
          targetSeasonYear: draftMeta.season?.year ?? null,
        }),
        page === 1 && latestPick
          ? prisma.player.findMany({
              where: { picks: { some: { draftId: id } } },
              orderBy: [{ position: 'asc' }, { name: 'asc' }],
            })
          : Promise.resolve([]),
      ]);
    // Without a filter the page is a slice of the full pool, which is loaded in the same order.
    const playersFetched =
      filteredPlayers ?? availablePlayersForStatlyZ.slice(skip, skip + pageSize + 1);

    const injuryDetailsByPlayerId = injuriesMeta.detailsByPlayerId;
    const catalogueDigest = createHash('sha1')
      .update(
        availablePlayersForStatlyZ
          .map((p) => {
            const injury = injuryDetailsByPlayerId.get(p.id);
            const adp = poolIntelligence.adpByPlayerId.get(p.id)?.adp ?? '';
            const rostered = poolIntelligence.rosteredPctByPlayerId.get(p.id) ?? '';
            const byes = resolveClubByeRounds(poolIntelligence.byeRoundsByClub, p.club).join(',');
            return `${p.id}:${p.club}:${p.position}:${(p as { previousPosition?: string | null }).previousPosition ?? ''}:${injury?.status ?? ''}:${injury?.detail ?? ''}:${injury?.returnLabel ?? ''}:${adp}:${rostered}:${byes}`;
          })
          .join('|')
      )
      .digest('hex');

    const timestamps: number[] = [draftMeta.createdAt.getTime()];
    if (draftMeta.startedAt) timestamps.push(draftMeta.startedAt.getTime());
    if (draftMeta.completedAt) timestamps.push(draftMeta.completedAt.getTime());
    if (latestPick?.madeAt) timestamps.push(latestPick.madeAt.getTime());
    if (injuriesMeta.confirmedAt) timestamps.push(injuriesMeta.confirmedAt.getTime());
    if (latestSeasonStatCalculatedAt) timestamps.push(latestSeasonStatCalculatedAt.getTime());
    const lastUpdated = new Date(Math.max(...timestamps));

    // Build weak ETag (v3) covering draft state, multi-year stats, ADP/byes, injuries, catalogue positions, and filters
    const etagBase = `${id}|players:v4|${lastUpdated.toISOString()}|${catalogueDigest}|${draftReadiness.playerPool.availableCount}|${draftReadiness.status}|${selectedCategories.map((category) => `${category}:${categoryDirections[category]}`).join(',')}|${statSeasonOptions.selectedSeason}|${statSeasonOptions.availableSeasons.slice(0, 3).join(',')}|${JSON.stringify(draftMeta.league?.settings?.positionLimitsJson ?? null)}|${q || ''}|${position || ''}|${page}|${pageSize}`;
    const etag = `W/"${createHash('sha1').update(etagBase).digest('hex')}"`;

    // Fast 304 on If-None-Match (supports comma-separated ETags and wildcard "*")
    const ifNoneMatch = request.headers.get('if-none-match');
    if (ifNoneMatch) {
      const raw = ifNoneMatch.trim();
      let isMatch = false;
      if (raw === '*') {
        isMatch = true;
      } else {
        const normalize = (t: string) =>
          t
            .replace(/^W\/\s*/i, '')
            .replace(/^"/, '')
            .replace(/"$/, '');
        const clientTags = raw
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
        const computedTag = normalize(etag);
        isMatch = clientTags.some((t) => normalize(t) === computedTag);
      }
      if (isMatch) {
        const notModified = new Response(null, { status: 304 });
        notModified.headers.set('Cache-Control', 'private, max-age=0, must-revalidate');
        notModified.headers.set('Pragma', 'no-cache');
        notModified.headers.set('Expires', '0');
        notModified.headers.set('ETag', etag);
        notModified.headers.set('Last-Modified', lastUpdated.toUTCString());
        return notModified;
      }
    }

    // Optional updatedSince conditional 304
    if (updatedSince) {
      const sinceDate = new Date(updatedSince);
      if (!Number.isNaN(sinceDate.getTime()) && lastUpdated <= sinceDate) {
        const notModified = new Response(null, { status: 304 });
        notModified.headers.set('Cache-Control', 'private, max-age=0, must-revalidate');
        notModified.headers.set('Pragma', 'no-cache');
        notModified.headers.set('Expires', '0');
        notModified.headers.set('ETag', etag);
        notModified.headers.set('Last-Modified', lastUpdated.toUTCString());
        return notModified;
      }
    }

    const hasMore = playersFetched.length > pageSize;
    const players = hasMore ? playersFetched.slice(0, pageSize) : playersFetched;
    let statsLookup: DraftPlayerStatsLookup | null = null;

    try {
      statsLookup = await loadDraftPlayerStatsLookup({ season: statSeasonOptions.selectedSeason });
    } catch (error) {
      logger.warn('Draft player stat enrichment unavailable', {
        draftId: id,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const withPoolIntelligence = <T extends { id: string; club: string }>(row: T) => {
      const injury = injuryDetailsByPlayerId.get(row.id);
      const adpMetric = poolIntelligence.adpByPlayerId.get(row.id);
      const rosteredPct = poolIntelligence.rosteredPctByPlayerId.get(row.id);
      const byeRounds = resolveClubByeRounds(poolIntelligence.byeRoundsByClub, row.club);
      return {
        ...row,
        ...(adpMetric ? { adp: adpMetric.adp, adpDraftCount: adpMetric.draftCount } : {}),
        ...(rosteredPct !== undefined ? { rosteredPct } : {}),
        ...(byeRounds.length > 0 ? { byeRounds } : {}),
        ...(injury
          ? {
              injuryStatus: injury.status,
              ...(injury.detail ? { injuryDetail: injury.detail } : {}),
              ...(injury.returnLabel ? { injuryReturn: injury.returnLabel } : {}),
            }
          : {}),
      };
    };
    const pageSources = players.map(withPoolIntelligence);
    const cohortSources = availablePlayersForStatlyZ.map(withPoolIntelligence);

    const basePlayers = pageSources.map((player) => buildAvailableDraftPlayer(player, statsLookup));
    const statlyZCohortPlayers = cohortSources.map((player) =>
      buildAvailableDraftPlayer(player, statsLookup)
    );
    const statlyZScores = calculateStatlyZScores(
      statlyZCohortPlayers,
      selectedCategories,
      categoryDirections
    );
    const { recentSeasonYears, lookupsBySeason } = await loadRecentDraftSeasonLookups({
      selectedSeason: statSeasonOptions.selectedSeason,
      availableSeasons: statSeasonOptions.availableSeasons,
      primaryLookup: statsLookup,
    });
    const multiSeasonSummaries = buildMultiSeasonPlayerSummaries({
      cohortPlayers: cohortSources,
      targetPlayerIds: new Set(pageSources.map((player) => player.id)),
      recentSeasonYears,
      lookupsBySeason,
      selectedCategories,
      categoryDirections,
    });

    const availableIds = new Set(availablePlayersForStatlyZ.map((player) => player.id));
    const draftedSources = draftedPlayersRaw
      .filter((player) => !availableIds.has(player.id))
      .map(withPoolIntelligence);
    const draftedBasePlayers = draftedSources.map((player) =>
      buildAvailableDraftPlayer(player, statsLookup)
    );
    const draftedZScores =
      draftedBasePlayers.length > 0
        ? calculateStatlyZScores(
            [...statlyZCohortPlayers, ...draftedBasePlayers],
            selectedCategories,
            categoryDirections
          )
        : null;
    const draftedPlayersPayload = draftedBasePlayers.map((player) => {
      const z = draftedZScores?.get(player.id);
      return {
        ...player,
        isAvailable: false,
        statlyZScore: z?.score ?? 0,
        statlyZBreakdown: z?.breakdown ?? [],
        statlyZMissingCategories: z?.missingCategories ?? selectedCategories,
      };
    });

    const data = {
      draftId: id,
      players: basePlayers.map((player) => {
        const statlyZScore = statlyZScores.get(player.id);

        return {
          ...player,
          recentSeasons: multiSeasonSummaries.get(player.id) ?? [],
          statlyZScore: statlyZScore?.score ?? 0,
          statlyZBreakdown: statlyZScore?.breakdown ?? [],
          statlyZMissingCategories: statlyZScore?.missingCategories ?? selectedCategories,
        };
      }),
      ...(draftedPlayersPayload.length > 0 ? { draftedPlayers: draftedPlayersPayload } : {}),
      pagination: {
        page,
        pageSize,
        hasMore,
        q: q || null,
        position: position || null,
      },
      selectedCategories,
      categoryDirections,
      positionLimits: normalizeDraftPositionLimits(draftMeta.league?.settings?.positionLimitsJson),
      seasonYear: draftMeta.season?.year ?? null,
      statSeason: statSeasonOptions.selectedSeason,
      statSeasons: statSeasonOptions.availableSeasons,
      draftReadiness,
      lastUpdated: lastUpdated.toISOString(),
    };

    const response = successResponse(data);
    response.headers.set('Cache-Control', 'private, max-age=0, must-revalidate');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('Expires', '0');
    response.headers.set('ETag', etag);
    response.headers.set('Last-Modified', lastUpdated.toUTCString());

    logger.info('Draft players retrieved', { draftId: id, page, pageSize, count: players.length });
    return response;
  } catch (error) {
    logger.error('Failed to retrieve draft players', {
      error: {
        name: error instanceof Error ? error.name : 'Unknown',
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      },
    });
    return errorResponse('Failed to retrieve draft players', 500);
  }
}
