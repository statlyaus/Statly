import { DEFAULT_DRAFT_POSITION_LIMITS, type DraftPositionLimits } from '@/lib/draftSettings';
import { roundTwoDecimals } from '@/lib/formatters';
import { parseAflPositions, type AflLineupPosition } from '@/lib/players/positionChange';
import type { DraftPlayer } from '@/types/draft';
import {
  categoryAggregation,
  FANTASY_CATEGORIES,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';

export type CategoryBuildStatus = 'strong' | 'balanced' | 'weak' | 'punted';

export interface SquadPositionFill {
  line: AflLineupPosition;
  filled: number;
  target: number;
  remaining: number;
}

export interface LeagueTeamDraftedSquad {
  teamId: string;
  players: readonly DraftPlayer[];
}

export interface CandidatePickImpactSummary {
  id: string;
  name: string;
  position: string;
  totalActiveZ: number;
}

export interface SquadCategoryProfile {
  category: FantasyCategoryKey;
  label: string;
  abbrev: string;
  totalZ: number;
  avgZ: number;
  scoredCount: number;
  status: CategoryBuildStatus;
  isLowWins: boolean;
  isRatio: boolean;
  leagueRank: number | null;
  leagueTeamCount: number | null;
  candidateDeltaZ: number | null;
  projectedTotalZ: number;
}

export interface SquadByeRoundSummary {
  round: number;
  count: number;
  isStack: boolean;
  playerNames: string[];
}

export interface SquadBuildAnalysis {
  playerCount: number;
  totalZ: number;
  positionFill: SquadPositionFill[];
  benchOrOverflow: number;
  categories: SquadCategoryProfile[];
  strongestCategories: SquadCategoryProfile[];
  weakestCategories: SquadCategoryProfile[];
  byeDistribution: SquadByeRoundSummary[];
  priorityPositions: AflLineupPosition[];
  candidate: CandidatePickImpactSummary | null;
}

// Scarce AFL lines receive dual-position players first so a DEF/MID fills DEF before MID.
const ALLOCATION_PRIORITY: readonly AflLineupPosition[] = ['RUC', 'DEF', 'FWD', 'MID'];
const DISPLAY_LINES: readonly AflLineupPosition[] = ['DEF', 'MID', 'RUC', 'FWD'];

function sumPlayersCategoryZ(
  players: readonly DraftPlayer[],
  category: FantasyCategoryKey
): { totalZ: number; scoredCount: number } {
  let totalZ = 0;
  let scoredCount = 0;
  for (const player of players) {
    const entry = player.statlyZBreakdown?.find((item) => item.category === category);
    if (entry && typeof entry.zScore === 'number' && Number.isFinite(entry.zScore)) {
      totalZ += entry.zScore;
      scoredCount += 1;
    }
  }
  return { totalZ: roundTwoDecimals(totalZ), scoredCount };
}

/**
 * Evaluates a drafted roster, pre-draft queue, or watchlist against the league's scoring
 * categories and starter slot limits to expose 9-cat stat shape, positional fill, and bye risk.
 */
export function buildSquadCategoryAnalysis(input: {
  players: readonly DraftPlayer[];
  categories: readonly FantasyCategoryKey[];
  puntedCategories?: readonly FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  positionLimits?: Partial<DraftPositionLimits> | null;
  candidatePlayer?: DraftPlayer | null;
  leagueSquads?: readonly LeagueTeamDraftedSquad[];
  viewerTeamId?: string | null;
}): SquadBuildAnalysis {
  const puntedSet = new Set<FantasyCategoryKey>(input.puntedCategories ?? []);
  const targets: Record<AflLineupPosition, number> = {
    DEF: input.positionLimits?.DEF ?? DEFAULT_DRAFT_POSITION_LIMITS.DEF,
    MID: input.positionLimits?.MID ?? DEFAULT_DRAFT_POSITION_LIMITS.MID,
    RUC: input.positionLimits?.RUC ?? DEFAULT_DRAFT_POSITION_LIMITS.RUC,
    FWD: input.positionLimits?.FWD ?? DEFAULT_DRAFT_POSITION_LIMITS.FWD,
  };

  const filled: Record<AflLineupPosition, number> = { DEF: 0, MID: 0, RUC: 0, FWD: 0 };
  let benchOrOverflow = 0;

  // Assign single-position players first, then dual-position players to the scarcest open line.
  const orderedForAllocation = [...input.players].sort((a, b) => {
    const aLines = parseAflPositions(a.position);
    const bLines = parseAflPositions(b.position);
    return aLines.length - bLines.length;
  });

  for (const player of orderedForAllocation) {
    const eligible = parseAflPositions(player.position);
    const chosen = ALLOCATION_PRIORITY.find(
      (line) => eligible.includes(line) && filled[line] < targets[line]
    );
    if (chosen) {
      filled[chosen] += 1;
    } else {
      benchOrOverflow += 1;
    }
  }

  const positionFill: SquadPositionFill[] = DISPLAY_LINES.map((line) => ({
    line,
    filled: filled[line],
    target: targets[line],
    remaining: Math.max(0, targets[line] - filled[line]),
  }));

  const breakdownMaps = input.players.map(
    (player) =>
      new Map((player.statlyZBreakdown ?? []).map((entry) => [entry.category, entry.zScore]))
  );

  const activeCandidate =
    input.candidatePlayer &&
    !input.players.some((player) => player.id === input.candidatePlayer?.id)
      ? input.candidatePlayer
      : null;
  const candidateBreakdown = activeCandidate
    ? new Map(
        (activeCandidate.statlyZBreakdown ?? []).map((entry) => [entry.category, entry.zScore])
      )
    : null;

  const canRankLeague = Boolean(
    input.viewerTeamId &&
    input.leagueSquads &&
    input.leagueSquads.length >= 2 &&
    input.leagueSquads.some((squad) => squad.teamId === input.viewerTeamId)
  );

  const validCategories = input.categories.filter((category) =>
    Boolean(FANTASY_CATEGORIES[category])
  );
  const categories: SquadCategoryProfile[] = validCategories.map((category) => {
    const meta = FANTASY_CATEGORIES[category];
    let totalZ = 0;
    let scoredCount = 0;
    for (const map of breakdownMaps) {
      const z = map.get(category);
      if (typeof z === 'number' && Number.isFinite(z)) {
        totalZ += z;
        scoredCount += 1;
      }
    }

    const avgZ = scoredCount > 0 ? roundTwoDecimals(totalZ / scoredCount) : 0;
    const roundedTotal = roundTwoDecimals(totalZ);
    const status: CategoryBuildStatus = puntedSet.has(category)
      ? 'punted'
      : avgZ >= 0.45
        ? 'strong'
        : avgZ <= -0.35
          ? 'weak'
          : 'balanced';

    let leagueRank: number | null = null;
    let leagueTeamCount: number | null = null;
    if (canRankLeague && input.leagueSquads && input.viewerTeamId) {
      const teamScores = input.leagueSquads.map((squad) =>
        squad.teamId === input.viewerTeamId
          ? { teamId: squad.teamId, totalZ: roundedTotal, scoredCount }
          : { teamId: squad.teamId, ...sumPlayersCategoryZ(squad.players, category) }
      );
      if (teamScores.some((entry) => entry.scoredCount > 0)) {
        const betterTeams = teamScores.filter(
          (entry) => entry.teamId !== input.viewerTeamId && entry.totalZ > roundedTotal
        ).length;
        leagueRank = betterTeams + 1;
        leagueTeamCount = teamScores.length;
      }
    }

    const rawCandidateZ = candidateBreakdown?.get(category);
    const candidateDeltaZ =
      typeof rawCandidateZ === 'number' && Number.isFinite(rawCandidateZ)
        ? roundTwoDecimals(rawCandidateZ)
        : null;
    const projectedTotalZ = roundTwoDecimals(roundedTotal + (candidateDeltaZ ?? 0));

    return {
      category,
      label: meta.label,
      abbrev: meta.abbrev ?? meta.shortLabel ?? meta.label,
      totalZ: roundedTotal,
      avgZ,
      scoredCount,
      status,
      isLowWins: input.categoryDirections?.[category] === 'LOW_WINS',
      isRatio: categoryAggregation(category).kind === 'ratio',
      leagueRank,
      leagueTeamCount,
      candidateDeltaZ,
      projectedTotalZ,
    };
  });

  const activeCategories = categories.filter((entry) => entry.status !== 'punted');
  const scoredActiveCategories = activeCategories.filter((entry) => entry.scoredCount > 0);
  const sortedByStrength = [...scoredActiveCategories].sort(
    (a, b) => b.totalZ - a.totalZ || a.label.localeCompare(b.label)
  );
  const strongestCategories = sortedByStrength.slice(0, 2);
  const strongestKeys = new Set(strongestCategories.map((entry) => entry.category));
  const weakestCategories = [...sortedByStrength]
    .reverse()
    .filter((entry) => !strongestKeys.has(entry.category))
    .slice(0, 2);

  const totalZ = roundTwoDecimals(activeCategories.reduce((sum, entry) => sum + entry.totalZ, 0));

  let candidate: CandidatePickImpactSummary | null = null;
  if (activeCandidate) {
    const hasBreakdown = categories.some((entry) => entry.candidateDeltaZ !== null);
    const totalActiveZ = hasBreakdown
      ? roundTwoDecimals(
          activeCategories.reduce((sum, entry) => sum + (entry.candidateDeltaZ ?? 0), 0)
        )
      : typeof activeCandidate.statlyZScore === 'number' &&
          Number.isFinite(activeCandidate.statlyZScore) &&
          puntedSet.size === 0
        ? roundTwoDecimals(activeCandidate.statlyZScore)
        : 0;
    candidate = {
      id: activeCandidate.id,
      name: activeCandidate.name,
      position: activeCandidate.position,
      totalActiveZ,
    };
  }

  const byesByRound = new Map<number, string[]>();
  for (const player of input.players) {
    for (const round of player.byeRounds ?? []) {
      if (round < 11 || round > 16) continue;
      const list = byesByRound.get(round) ?? [];
      list.push(player.name);
      byesByRound.set(round, list);
    }
  }

  const byeDistribution: SquadByeRoundSummary[] = Array.from(byesByRound.entries())
    .map(([round, playerNames]) => ({
      round,
      count: playerNames.length,
      isStack: playerNames.length >= 3,
      playerNames,
    }))
    .sort((a, b) => a.round - b.round);

  const priorityPositions = ALLOCATION_PRIORITY.filter((line) => targets[line] - filled[line] > 0);

  return {
    playerCount: input.players.length,
    totalZ,
    positionFill,
    benchOrOverflow,
    categories,
    strongestCategories,
    weakestCategories,
    byeDistribution,
    priorityPositions,
    candidate,
  };
}
