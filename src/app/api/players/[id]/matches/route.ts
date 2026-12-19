export const runtime = 'nodejs';

import { type NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { commonErrors, successResponse } from '@/lib/apiResponse';
import { prisma } from '@/lib/prisma';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { calculateTotalValue, type PlayerStats } from '@/types/fantasyCategories';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getTeamAbbreviation, getTeamName } from '@/lib/teamLogos';
import { FOOTYWIRE_STATS_PROVIDER } from '@/server/players/footywireIdentity';
import { loadSeasonCategoryBaselines, scoreMatchStatlyZ } from '@/server/players/matchStatlyZ';

type MatchRecord = {
  round: number;
  opposition: string;
  opponent: string;
  fantasyScore: number;
  statlyZScore: number | null;
  totalValue: number | null;
  categoryZScores: Record<string, number>;
  stats: Record<string, number>;
  season: number;
  matchDate: string | null;
  venue: string | null;
  team: string;
};

function titleCaseSlug(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part) => (part ? `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}` : part))
    .join(' ');
}

function buildNameCandidates(id: string): string[] {
  const decodedId = decodeURIComponent(id).trim();
  const words = decodedId.replace(/[_-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const candidates = new Set<string>([decodedId, titleCaseSlug(decodedId)]);

  if (words.length > 2) {
    candidates.add(titleCaseSlug(words.slice(0, -1).join(' ')));
  }

  return Array.from(candidates).filter(Boolean);
}

function readStat(statsJson: unknown, keys: string[]): number {
  if (!statsJson || typeof statsJson !== 'object' || Array.isArray(statsJson)) return 0;
  const source = statsJson as Record<string, unknown>;
  for (const key of keys) {
    const value = source[key];
    if (value !== null && value !== undefined && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return 0;
}

async function resolvePlayerLookup(id: string): Promise<{
  canonicalPlayerIds: string[];
  verifiedFootywireUids: string[];
  playerNames: string[];
}> {
  const decodedId = decodeURIComponent(id).trim();
  const candidates = buildNameCandidates(decodedId);

  const dbPlayers = await prisma.player.findMany({
    where: {
      OR: [
        { id: decodedId },
        { name: { in: candidates } },
        { name: { startsWith: candidates[candidates.length - 1] ?? decodedId } },
      ],
    },
    select: {
      id: true,
      name: true,
      externalIdentities: {
        where: { provider: FOOTYWIRE_STATS_PROVIDER, verifiedAt: { not: null } },
        select: { externalId: true },
      },
    },
    take: 5,
  });

  const exactIdPlayer = dbPlayers.find((player) => player.id === decodedId);
  const matchedPlayers = exactIdPlayer ? [exactIdPlayer] : dbPlayers;

  const canonicalPlayerIds = matchedPlayers.map((player) => player.id);
  const verifiedFootywireUids = matchedPlayers.flatMap((player) =>
    (player.externalIdentities ?? []).map((identity) => identity.externalId)
  );
  const playerNames = Array.from(
    new Set([...matchedPlayers.map((player) => player.name), ...candidates])
  );

  return { canonicalPlayerIds, verifiedFootywireUids, playerNames };
}

function normalizeOpponentKey(opponent: string): string {
  return getTeamAbbreviation(opponent || 'Unknown').toLowerCase();
}

function hasFiniteScore(value: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function getMatchCompleteness(match: MatchRecord): number {
  const statTotal = Object.values(match.stats).reduce(
    (sum, value) => sum + Math.abs(value || 0),
    0
  );

  return (
    (match.venue ? 10 : 0) +
    (match.matchDate ? 2 : 0) +
    (hasFiniteScore(match.statlyZScore) ? 6 : 0) +
    (statTotal > 0 ? 6 : 0)
  );
}

function hasMatchLogPayload(match: MatchRecord): boolean {
  return (
    Boolean(match.venue || match.matchDate) ||
    hasFiniteScore(match.statlyZScore) ||
    Object.values(match.stats).some((value) => value > 0)
  );
}

function mergeStats(primary: Record<string, number>, secondary: Record<string, number>) {
  const merged: Record<string, number> = {};
  const keys = new Set([...Object.keys(primary), ...Object.keys(secondary)]);

  keys.forEach((key) => {
    const primaryValue = primary[key];
    const secondaryValue = secondary[key];
    merged[key] =
      typeof primaryValue === 'number' && primaryValue !== 0
        ? primaryValue
        : typeof secondaryValue === 'number'
          ? secondaryValue
          : primaryValue || 0;
  });

  return merged;
}

function mergeMatchRows(existing: MatchRecord, incoming: MatchRecord): MatchRecord {
  const incomingIsBetter = getMatchCompleteness(incoming) >= getMatchCompleteness(existing);
  const primary = incomingIsBetter ? incoming : existing;
  const secondary = incomingIsBetter ? existing : incoming;

  return {
    ...primary,
    opposition: primary.opposition !== 'Unknown' ? primary.opposition : secondary.opposition,
    opponent: primary.opponent !== 'Unknown' ? primary.opponent : secondary.opponent,
    fantasyScore: primary.fantasyScore || secondary.fantasyScore,
    statlyZScore: primary.statlyZScore ?? secondary.statlyZScore,
    totalValue: primary.totalValue ?? secondary.totalValue,
    categoryZScores:
      Object.keys(primary.categoryZScores).length > 0
        ? primary.categoryZScores
        : secondary.categoryZScores,
    stats: mergeStats(primary.stats, secondary.stats),
    matchDate: primary.matchDate || secondary.matchDate,
    venue: primary.venue || secondary.venue,
    team: primary.team !== 'Unknown' ? primary.team : secondary.team,
  };
}

function mergeDuplicateMatches(matches: MatchRecord[]): MatchRecord[] {
  const matchesByGame = new Map<string, MatchRecord>();

  matches.forEach((match) => {
    const key = `${match.season}:${match.round}:${normalizeOpponentKey(match.opponent)}`;
    const existing = matchesByGame.get(key);
    matchesByGame.set(key, existing ? mergeMatchRows(existing, match) : match);
  });

  return Array.from(matchesByGame.values()).sort(
    (a, b) => b.season - a.season || b.round - a.round || a.opponent.localeCompare(b.opponent)
  );
}

const checkRateLimit = withRateLimit(rateLimitConfigs.public);

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const rateLimit = await checkRateLimit(request);
  if (!rateLimit.success) {
    return NextResponse.json(rateLimit.body, {
      status: rateLimit.status,
      headers: rateLimit.headers,
    });
  }

  try {
    const { id } = await params;
    const { canonicalPlayerIds, verifiedFootywireUids, playerNames } =
      await resolvePlayerLookup(id);

    const whereConditions: Array<Record<string, unknown>> = [];
    if (canonicalPlayerIds.length > 0) {
      whereConditions.push({ playerId: { in: canonicalPlayerIds } });
    }
    if (verifiedFootywireUids.length > 0) {
      whereConditions.push({ footywirePlayerUid: { in: verifiedFootywireUids } });
    }
    if (whereConditions.length === 0 && playerNames.length > 0) {
      whereConditions.push({ playerName: { in: playerNames } });
    }

    if (whereConditions.length === 0) {
      return successResponse([]);
    }

    const rows = await prisma.playerMatchStat.findMany({
      where: { OR: whereConditions },
      include: {
        match: {
          select: {
            startTimeUtc: true,
            venue: true,
          },
        },
      },
      orderBy: [{ season: 'desc' }, { roundNumber: 'desc' }],
    });

    if (rows.length === 0) {
      return successResponse([]);
    }

    const currentSeason = await resolveCurrentStatsSeason();
    const seasons = rows.map((row) =>
      Number.isFinite(row.season) && row.season > 0 ? row.season : currentSeason
    );
    const seasonBaselines = await loadSeasonCategoryBaselines(seasons);

    const rawMatches: MatchRecord[] = rows.map((row) => {
      const opponent = getTeamName(row.opposition || 'Unknown') || 'Unknown';
      const round = Number.isFinite(row.roundNumber) ? row.roundNumber : 0;
      const season = Number.isFinite(row.season) && row.season > 0 ? row.season : currentSeason;

      const stat = (...keys: string[]) => readStat(row.statsJson, keys);

      const playerStats: PlayerStats = {
        games: 1,
        kicks: stat('kicks'),
        handballs: stat('handballs'),
        marks: stat('marks'),
        tackles: stat('tackles'),
        goals: stat('goals'),
        hitouts: stat('hitouts', 'hit_outs'),
        clearances: stat('clearances'),
        inside50s: stat('inside_50s'),
        rebound50s: stat('rebound_50s'),
        clangers: stat('clangers'),
        contestedPossessions: stat('contested_possessions'),
        uncontestedPossessions: stat('uncontested_possessions'),
        freesFor: stat('frees_for'),
        freesAgainst: stat('frees_against'),
        onePercenters: stat('one_percenters'),
        goalAssists: stat('goal_assists'),
        timeOnGroundPct: stat('time_on_ground_percentage', 'tog_pct'),
        disposalEffPct: stat('disposal_efficiency'),
        turnovers: stat('turnovers'),
        intercepts: stat('intercepts'),
        metresGained: stat('metres_gained'),
        contestedMarks: stat('contested_marks'),
        effectiveDisposals: stat('effective_disposals'),
        scoreInvolvements: stat('score_involvements'),
      };

      const customFantasyScore = calculateTotalValue(playerStats);
      const { statlyZScore, categoryZScores } = scoreMatchStatlyZ(
        row.statsJson,
        seasonBaselines.get(season)
      );

      return {
        round,
        opposition: opponent,
        opponent,
        fantasyScore: customFantasyScore,
        statlyZScore,
        totalValue: statlyZScore,
        categoryZScores,
        stats: {
          disposals: stat('disposals'),
          kicks: stat('kicks'),
          handballs: stat('handballs'),
          marks: stat('marks'),
          goals: stat('goals'),
          behinds: stat('behinds'),
          tackles: stat('tackles'),
          hitouts: stat('hitouts', 'hit_outs'),
          inside_50s: stat('inside_50s'),
          rebound_50s: stat('rebound_50s'),
          clangers: stat('clangers'),
          contested_possessions: stat('contested_possessions'),
          uncontested_possessions: stat('uncontested_possessions'),
          effective_disposals: stat('effective_disposals'),
          disposal_efficiency: stat('disposal_efficiency'),
          contested_marks: stat('contested_marks'),
          intercepts: stat('intercepts'),
          clearances: stat('clearances'),
          metres_gained: stat('metres_gained'),
          score_involvements: stat('score_involvements'),
          goal_assists: stat('goal_assists'),
          frees_for: stat('frees_for'),
          frees_against: stat('frees_against'),
          one_percenters: stat('one_percenters'),
          turnovers: stat('turnovers'),
          time_on_ground_percentage: stat('time_on_ground_percentage', 'tog_pct'),
        },
        season,
        matchDate: row.match?.startTimeUtc ? row.match.startTimeUtc.toISOString() : null,
        venue: row.match?.venue ?? null,
        team: row.team || 'Unknown',
      };
    });

    const mergedMatches = mergeDuplicateMatches(rawMatches);
    const matches = mergedMatches.filter(hasMatchLogPayload);

    return successResponse(matches);
  } catch (error) {
    const { id } = await params;
    logger.error('Failed to fetch player matches', error, { playerId: id });
    return commonErrors.internalServerError('Failed to fetch player matches');
  }
}
