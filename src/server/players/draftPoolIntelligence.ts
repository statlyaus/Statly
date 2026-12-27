import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getTeamName } from '@/lib/teamLogos';
import { LISTED_AFL_MATCHES } from '@/server/etl/listedAflMatches';

export interface PlayerAdpMetric {
  adp: number;
  draftCount: number;
}

export interface DraftPoolMarketMetrics {
  adpByPlayerId: Map<string, PlayerAdpMetric>;
  rosteredPctByPlayerId: Map<string, number>;
  byeRoundsByClub: Map<string, number[]>;
}

export interface DraftPoolIntelligenceClient {
  pick?: {
    groupBy?: (...args: unknown[]) => Promise<unknown>;
  };
  draft?: {
    findMany?: (...args: unknown[]) => Promise<unknown>;
  };
  leagueRosterPlayer?: {
    groupBy?: (...args: unknown[]) => Promise<unknown>;
  };
  aflMatch?: {
    findMany?: (...args: unknown[]) => Promise<unknown>;
  };
}

const MIN_COMPLETED_DRAFT_PICKS = 10;
const INTELLIGENCE_CACHE_TTL_MS = 60_000;
const intelligenceCache = new Map<
  string,
  { expiresAt: number; promise: Promise<DraftPoolMarketMetrics> }
>();

function roundOneDecimal(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function normalizeInjuryText(raw: string | null | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed || collapsed === '-' || collapsed === '—' || /^n\/?a$/i.test(collapsed)) {
    return undefined;
  }
  return collapsed;
}

function canonicalClubKey(club: string): string {
  const trimmed = club.trim();
  if (!trimmed) return '';
  return getTeamName(trimmed).toLowerCase();
}

export function resolveClubByeRounds(
  byeRoundsByClub: ReadonlyMap<string, number[]>,
  club: string | null | undefined
): number[] {
  if (!club) return [];
  const key = canonicalClubKey(club);
  return key ? (byeRoundsByClub.get(key) ?? []) : [];
}

type PickGroupRow = {
  playerId?: string | null;
  _avg?: { overall?: number | null };
  _count?: { _all?: number };
};

async function loadConsensusAdp(
  preferredYear: number | null,
  client: DraftPoolIntelligenceClient
): Promise<Map<string, PlayerAdpMetric>> {
  const groupBy = client.pick?.groupBy;
  if (typeof groupBy !== 'function') return new Map();

  try {
    let rows: PickGroupRow[] = [];
    if (typeof preferredYear === 'number' && Number.isInteger(preferredYear)) {
      const seasonRows = (await groupBy({
        by: ['playerId'],
        where: {
          // A kept player takes an early pick slot whatever he is worth, so he says nothing here.
          isKeeper: false,
          draft: {
            status: 'COMPLETED',
            totalPicks: { gte: MIN_COMPLETED_DRAFT_PICKS },
            season: { year: preferredYear },
          },
        },
        _avg: { overall: true },
        _count: { _all: true },
      })) as PickGroupRow[];
      if (Array.isArray(seasonRows) && seasonRows.length > 0) {
        rows = seasonRows;
      }
    }

    // Before this season's first drafts complete, fall back to last season's drafts only.
    if (rows.length === 0 && typeof preferredYear === 'number') {
      const fallbackRows = (await groupBy({
        by: ['playerId'],
        where: {
          // A kept player takes an early pick slot whatever he is worth, so he says nothing here.
          isKeeper: false,
          draft: {
            status: 'COMPLETED',
            totalPicks: { gte: MIN_COMPLETED_DRAFT_PICKS },
            season: { year: preferredYear - 1 },
          },
        },
        _avg: { overall: true },
        _count: { _all: true },
      })) as PickGroupRow[];
      if (Array.isArray(fallbackRows)) {
        rows = fallbackRows;
      }
    }

    const result = new Map<string, PlayerAdpMetric>();
    for (const row of rows) {
      const playerId = row.playerId;
      const avg = row._avg?.overall;
      const count = row._count?._all ?? 0;
      if (
        typeof playerId === 'string' &&
        typeof avg === 'number' &&
        Number.isFinite(avg) &&
        avg > 0 &&
        count > 0
      ) {
        result.set(playerId, { adp: roundOneDecimal(avg), draftCount: count });
      }
    }
    return result;
  } catch (error) {
    logger.warn('Draft pool consensus ADP query failed', { preferredYear, error });
    return new Map();
  }
}

async function loadRosteredPercentages(
  targetYear: number | null,
  client: DraftPoolIntelligenceClient
): Promise<Map<string, number>> {
  const findDrafts = client.draft?.findMany;
  const groupRosters = client.leagueRosterPlayer?.groupBy;
  if (
    targetYear === null ||
    typeof findDrafts !== 'function' ||
    typeof groupRosters !== 'function'
  ) {
    return new Map();
  }

  try {
    const activeCompletedDrafts = (await findDrafts({
      where: {
        status: 'COMPLETED',
        totalPicks: { gte: MIN_COMPLETED_DRAFT_PICKS },
        season: { year: targetYear, activeForLeague: { isNot: null } },
      },
      select: { leagueId: true },
    })) as Array<{ leagueId?: string | null }>;

    const leagueIds = Array.from(
      new Set(
        (Array.isArray(activeCompletedDrafts) ? activeCompletedDrafts : [])
          .map((row) => row.leagueId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );
    if (leagueIds.length === 0) return new Map();

    const rosterGroups = (await groupRosters({
      by: ['playerId'],
      where: { leagueId: { in: leagueIds } },
      _count: { _all: true },
    })) as Array<{ playerId?: string | null; _count?: { _all?: number } }>;

    const result = new Map<string, number>();
    for (const row of Array.isArray(rosterGroups) ? rosterGroups : []) {
      const count = row._count?._all ?? 0;
      if (typeof row.playerId === 'string' && count > 0) {
        result.set(row.playerId, Math.min(100, Math.round((count / leagueIds.length) * 100)));
      }
    }
    return result;
  } catch (error) {
    logger.warn('Draft pool rostered percentage query failed', { targetYear, error });
    return new Map();
  }
}

async function loadSeasonByeRounds(
  season: number | null,
  client: DraftPoolIntelligenceClient
): Promise<Map<string, number[]>> {
  const findMatches = client.aflMatch?.findMany;
  if (season === null || typeof findMatches !== 'function') return new Map();

  try {
    const matches = (await findMatches({
      where: {
        season,
        roundNumber: { gte: 1, lte: 24 },
        ...LISTED_AFL_MATCHES,
      },
      select: { roundNumber: true, homeTeam: true, awayTeam: true },
    })) as Array<{ roundNumber: number; homeTeam: string; awayTeam: string }>;

    if (!Array.isArray(matches) || matches.length === 0) return new Map();

    const roundsPlayedByClub = new Map<string, Set<number>>();
    const allRounds = new Set<number>();

    for (const match of matches) {
      if (!Number.isInteger(match.roundNumber)) continue;
      allRounds.add(match.roundNumber);
      for (const rawClub of [match.homeTeam, match.awayTeam]) {
        const key = canonicalClubKey(rawClub);
        if (!key) continue;
        const played = roundsPlayedByClub.get(key) ?? new Set<number>();
        played.add(match.roundNumber);
        roundsPlayedByClub.set(key, played);
      }
    }

    const sortedRounds = Array.from(allRounds).sort((a, b) => a - b);
    const result = new Map<string, number[]>();
    for (const [clubKey, played] of roundsPlayedByClub.entries()) {
      const byes = sortedRounds.filter((round) => !played.has(round));
      if (byes.length > 0) {
        result.set(clubKey, byes);
      }
    }
    return result;
  } catch (error) {
    logger.warn('Draft pool bye rounds query failed', { season, error });
    return new Map();
  }
}

/** The fantasy season being drafted: the league season's year, else the season after the stats. */
function resolveTargetYear(options: {
  statsSeason: number | null;
  targetSeasonYear?: number | null;
}): number | null {
  if (typeof options.targetSeasonYear === 'number') return options.targetSeasonYear;
  return options.statsSeason !== null ? options.statsSeason + 1 : null;
}

export async function loadDraftPoolIntelligence(
  options: { statsSeason: number | null; targetSeasonYear?: number | null },
  client?: DraftPoolIntelligenceClient
): Promise<DraftPoolMarketMetrics> {
  const effectiveClient = client ?? (prisma as unknown as DraftPoolIntelligenceClient);
  const canCache = client === undefined && process.env.NODE_ENV !== 'test';
  const cacheKey = `${options.statsSeason ?? 'latest'}:${options.targetSeasonYear ?? 'auto'}`;
  const now = Date.now();

  if (canCache) {
    const cached = intelligenceCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.promise;
    }
  }

  const targetYear = resolveTargetYear(options);
  const load = (async (): Promise<DraftPoolMarketMetrics> => {
    // A missing target-season fixture shows no byes rather than last season's.
    const [adpByPlayerId, rosteredPctByPlayerId, byeRoundsByClub] = await Promise.all([
      loadConsensusAdp(targetYear, effectiveClient),
      loadRosteredPercentages(targetYear, effectiveClient),
      loadSeasonByeRounds(targetYear, effectiveClient),
    ]);
    return { adpByPlayerId, rosteredPctByPlayerId, byeRoundsByClub };
  })();

  if (canCache) {
    intelligenceCache.set(cacheKey, {
      expiresAt: now + INTELLIGENCE_CACHE_TTL_MS,
      promise: load,
    });
    load.catch(() => {
      const current = intelligenceCache.get(cacheKey);
      if (current?.promise === load) intelligenceCache.delete(cacheKey);
    });
  }

  return load;
}
