import { DEFAULT_DRAFT_POSITION_LIMITS, type DraftPositionLimits } from '@/lib/draftSettings';
import { parseAflPositions, type AflLineupPosition } from '@/lib/players/positionChange';
import type { DraftPlayer } from '@/types/draft';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

export type CategoryBuildStatus = 'strong' | 'balanced' | 'weak' | 'punted';

export interface SquadPositionFill {
  line: AflLineupPosition;
  filled: number;
  target: number;
  remaining: number;
}

export interface SquadCategoryProfile {
  category: FantasyCategoryKey;
  label: string;
  abbrev: string;
  totalZ: number;
  avgZ: number;
  scoredCount: number;
  status: CategoryBuildStatus;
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
}

// Scarce AFL lines receive dual-position players first so a DEF/MID fills DEF before MID.
const ALLOCATION_PRIORITY: readonly AflLineupPosition[] = ['RUC', 'DEF', 'FWD', 'MID'];
const DISPLAY_LINES: readonly AflLineupPosition[] = ['DEF', 'MID', 'RUC', 'FWD'];

function roundTwoDecimals(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Evaluates a drafted roster, pre-draft queue, or watchlist against the league's scoring
 * categories and starter slot limits to expose 9-cat stat shape, positional fill, and bye risk.
 */
export function buildSquadCategoryAnalysis(input: {
  players: readonly DraftPlayer[];
  categories: readonly FantasyCategoryKey[];
  puntedCategories?: readonly FantasyCategoryKey[];
  positionLimits?: Partial<DraftPositionLimits> | null;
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

    return {
      category,
      label: meta.label,
      abbrev: meta.abbrev ?? meta.shortLabel ?? meta.label,
      totalZ: roundedTotal,
      avgZ,
      scoredCount,
      status,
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
  };
}
