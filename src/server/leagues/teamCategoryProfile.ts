import { pooledRatio } from '@/lib/players/ratioStats';
import { readPerGameValue, readSeasonRatioTotals } from '@/lib/players/readPerGameValue';
import { prisma } from '@/lib/prisma';
import { listLatestSeasonStatPlayers } from '@/server/players/playerPoolReadModel';
import {
  FANTASY_CATEGORIES,
  categoryAggregation,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { PlayerSeasonStatSource } from '@/types/players';

import { activeSeasonIdOf } from './activeSeason';
import { isActivePrismaMembership } from './membership';
import { normalizeCategoryDirections } from './categoryDirections';
import { parseLeagueCategories } from './defaultLineups';
import {
  aggregateFinalizedCategoryTotals,
  loadFinalizedCategoryValues,
  parseStoredCategoryRows,
  type StoredCategoryValues,
} from './matchupReadModel';
import type { CategoryDirection } from './scoringTypes';

export interface TeamCategoryStanding {
  key: FantasyCategoryKey;
  label: string;
  /**
   * The viewer's per-round average across finalized regular-season rounds. A ratio category (DE%)
   * is the season ratio instead (season effective disposals / season disposals), null when the
   * team had no season disposals.
   */
  average: number | null;
  /** The mean of the teams' averages; for a ratio category, the league's pooled season ratio. */
  leagueAverage: number | null;
  /** 1 is best in the league, honouring low-wins categories. A team with no value ranks last. */
  rank: number;
  lowWins: boolean;
}

export interface TeamCategoryProfile {
  memberId: string;
  teamName: string;
  roundsPlayed: number;
  teamCount: number;
  /** True when pre-Round-1 ranks come from rostered players' prior-season averages. */
  provisional?: boolean;
  categories: TeamCategoryStanding[];
}

interface BuildInput {
  viewerMemberId: string;
  members: ReadonlyArray<{ id: string; teamName: string }>;
  categories: readonly FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  finalizedScores: ReadonlyArray<{ memberId: string; categoriesJson: unknown }>;
  /** Rostered players' prior-season stat sources per active member, used when roundsPlayed === 0. */
  rostersByMemberId?: ReadonlyMap<string, readonly PlayerSeasonStatSource[]>;
}

const roundToTenth = (value: number) => Math.round(value * 10) / 10;
// Pools every team's rows under one key to get the league's season ratio.
const POOLED_LEAGUE_KEY = '\u0000league';

function rankCategoryStanding({
  category,
  viewerMemberId,
  lowWins,
  averages,
  leagueAverage,
}: {
  category: FantasyCategoryKey;
  viewerMemberId: string;
  lowWins: boolean;
  averages: ReadonlyArray<{ memberId: string; average: number | null }>;
  leagueAverage: number | null;
}): TeamCategoryStanding {
  const average = averages.find((entry) => entry.memberId === viewerMemberId)?.average ?? null;
  const valued = averages.flatMap((entry) => (entry.average === null ? [] : [entry.average]));
  const better =
    average === null
      ? valued.length
      : valued.filter((value) => (lowWins ? value < average : value > average)).length;
  return {
    key: category,
    label: FANTASY_CATEGORIES[category]?.label ?? category,
    average: average === null ? null : roundToTenth(average),
    leagueAverage: leagueAverage === null ? null : roundToTenth(leagueAverage),
    rank: better + 1,
    lowWins,
  };
}

function buildProvisionalCategories(input: BuildInput): TeamCategoryStanding[] | null {
  const rosters = input.rostersByMemberId;
  if (!rosters || (rosters.get(input.viewerMemberId)?.length ?? 0) === 0) return null;

  return input.categories.map((category) => {
    const aggregation = categoryAggregation(category);
    const lowWins = input.categoryDirections[category] === 'LOW_WINS';
    if (aggregation.kind === 'ratio') {
      let leagueNum = 0;
      let leagueDen = 0;
      const averages = input.members.map(({ id }) => {
        let numerator = 0;
        let denominator = 0;
        for (const source of rosters.get(id) ?? []) {
          const totals = readSeasonRatioTotals(source, category);
          if (!totals || totals.games <= 0) continue;
          numerator += totals.numerator / totals.games;
          denominator += totals.denominator / totals.games;
        }
        leagueNum += numerator;
        leagueDen += denominator;
        return {
          memberId: id,
          average: pooledRatio({ numerator, denominator }, aggregation.scale),
        };
      });
      return rankCategoryStanding({
        category,
        viewerMemberId: input.viewerMemberId,
        lowWins,
        averages,
        leagueAverage: pooledRatio(
          { numerator: leagueNum, denominator: leagueDen },
          aggregation.scale
        ),
      });
    }

    const averages = input.members.map(({ id }) => {
      let sum = 0;
      let counted = 0;
      for (const source of rosters.get(id) ?? []) {
        const value = readPerGameValue(source, category);
        if (value === null) continue;
        sum += value;
        counted += 1;
      }
      return { memberId: id, average: counted > 0 ? sum : null };
    });
    const valued = averages.flatMap((entry) => (entry.average === null ? [] : [entry.average]));
    return rankCategoryStanding({
      category,
      viewerMemberId: input.viewerMemberId,
      lowWins,
      averages,
      leagueAverage:
        valued.length > 0 ? valued.reduce((acc, v) => acc + v, 0) / valued.length : null,
    });
  });
}

/** Per-round category averages for every team, then the viewer's rank in each category. */
export function buildTeamCategoryProfile(input: BuildInput): TeamCategoryProfile | null {
  const viewer = input.members.find((member) => member.id === input.viewerMemberId);
  if (!viewer) return null;

  const memberIds = new Set(input.members.map((member) => member.id));
  const roundsByMember = new Map<string, number>();
  const totalsByMember = new Map<string, Map<FantasyCategoryKey, number>>();

  for (const score of input.finalizedScores) {
    if (!memberIds.has(score.memberId)) continue;
    roundsByMember.set(score.memberId, (roundsByMember.get(score.memberId) ?? 0) + 1);
    const totals = totalsByMember.get(score.memberId) ?? new Map<FantasyCategoryKey, number>();
    for (const row of parseStoredCategoryRows(score.categoriesJson)) {
      const category = row.category;
      totals.set(category, (totals.get(category) ?? 0) + (row.homeValue ?? 0));
    }
    totalsByMember.set(score.memberId, totals);
  }

  const roundsPlayed = roundsByMember.get(viewer.id) ?? 0;
  const base = {
    memberId: viewer.id,
    teamName: viewer.teamName,
    roundsPlayed,
    teamCount: input.members.length,
  };
  if (roundsPlayed === 0) {
    const provisionalCategories = buildProvisionalCategories(input);
    return provisionalCategories
      ? { ...base, provisional: true, categories: provisionalCategories }
      : { ...base, provisional: false, categories: [] };
  }

  const memberScores = input.finalizedScores.filter((score) => memberIds.has(score.memberId));
  const averagesFor = (
    category: FantasyCategoryKey
  ): Array<{ memberId: string; average: number | null }> => {
    if (categoryAggregation(category).kind === 'sum') {
      return [...roundsByMember.entries()].map(([memberId, rounds]) => ({
        memberId,
        average: (totalsByMember.get(memberId)?.get(category) ?? 0) / rounds,
      }));
    }
    const seasonValues = aggregateFinalizedCategoryTotals(memberScores, category);
    return [...roundsByMember.keys()].map((memberId) => ({
      memberId,
      average: seasonValues.get(memberId) ?? null,
    }));
  };
  const leagueAverageFor = (
    category: FantasyCategoryKey,
    averages: ReadonlyArray<{ average: number | null }>
  ): number | null => {
    if (categoryAggregation(category).kind !== 'sum') {
      const pooled = memberScores.map((score) => ({ ...score, memberId: POOLED_LEAGUE_KEY }));
      return aggregateFinalizedCategoryTotals(pooled, category).get(POOLED_LEAGUE_KEY) ?? null;
    }
    return averages.reduce((sum, entry) => sum + (entry.average ?? 0), 0) / averages.length;
  };

  return {
    ...base,
    provisional: false,
    categories: input.categories.map((category) => {
      const averages = averagesFor(category);
      return rankCategoryStanding({
        category,
        viewerMemberId: viewer.id,
        lowWins: input.categoryDirections[category] === 'LOW_WINS',
        averages,
        leagueAverage: leagueAverageFor(category, averages),
      });
    }),
  };
}

/** One score per member and round again, holding only each category's own-side value and ratio. */
function scoresFromCategoryValues(values: readonly StoredCategoryValues[]) {
  const scoresByMemberId = new Map<string, Array<Array<Record<string, unknown>>>>();
  for (const { memberId, category, stored } of values) {
    const scores = scoresByMemberId.get(memberId) ?? stored.map(() => []);
    stored.forEach(([homeValue, homeRatio], index) =>
      scores[index].push({ category, homeValue, homeRatio })
    );
    scoresByMemberId.set(memberId, scores);
  }
  return [...scoresByMemberId].flatMap(([memberId, scores]) =>
    scores.map((categoriesJson) => ({ memberId, categoriesJson }))
  );
}

/**
 * A team's category profile in one league: the viewer's own, or `memberId`'s. Only an active member
 * of the league gets a profile; everyone else gets null, so the page cannot read another league's
 * scores.
 */
export async function loadTeamCategoryProfile({
  leagueId,
  viewerUserId,
  memberId,
}: {
  leagueId: string;
  viewerUserId: string;
  memberId?: string;
}): Promise<TeamCategoryProfile | null> {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    select: {
      categoriesJson: true,
      activeSeasonId: true,
      settings: { select: { categoryDirectionsJson: true, competitionRulesVersion: true } },
      members: { select: { id: true, userId: true, teamName: true, isActive: true, status: true } },
    },
  });
  if (!league?.settings) return null;

  const members = league.members.filter(isActivePrismaMembership);
  const viewer = members.find((member) => member.userId === viewerUserId);
  if (!viewer) return null;
  const team = memberId ? members.find((member) => member.id === memberId) : viewer;
  if (!team) return null;

  const categories = parseLeagueCategories(league.categoriesJson);
  const fixture = {
    leagueId,
    seasonId: activeSeasonIdOf({ id: leagueId, activeSeasonId: league.activeSeasonId }),
    fixtureVersion: league.settings.competitionRulesVersion,
  };
  const finalizedScores = scoresFromCategoryValues(
    await loadFinalizedCategoryValues(
      prisma,
      categories.map((category) => ({ ...fixture, category }))
    )
  );

  let rostersByMemberId: Map<string, PlayerSeasonStatSource[]> | undefined;
  if (!finalizedScores.some((score) => score.memberId === team.id)) {
    const activeMemberIds = new Set(members.map((member) => member.id));
    const rosterRows = await prisma.leagueRosterPlayer.findMany({
      where: { leagueId },
      select: { memberId: true, playerId: true },
    });
    const activeRoster = rosterRows.filter((row) => activeMemberIds.has(row.memberId));
    if (activeRoster.length > 0) {
      const playerIds = [...new Set(activeRoster.map((row) => row.playerId))];
      const statPlayers = await listLatestSeasonStatPlayers(playerIds).catch(() => []);
      const sourceByPlayerId = new Map<string, PlayerSeasonStatSource>();
      for (const player of statPlayers) {
        const source = player.statsSeason
          ? player.statsBySeason?.[String(player.statsSeason)]
          : undefined;
        if (source) sourceByPlayerId.set(player.id, source);
      }
      rostersByMemberId = new Map();
      for (const row of activeRoster) {
        const source = sourceByPlayerId.get(row.playerId);
        if (!source) continue;
        const list = rostersByMemberId.get(row.memberId) ?? [];
        list.push(source);
        rostersByMemberId.set(row.memberId, list);
      }
    }
  }

  return buildTeamCategoryProfile({
    viewerMemberId: team.id,
    members,
    categories,
    categoryDirections: normalizeCategoryDirections(
      categories,
      league.settings.categoryDirectionsJson
    ),
    finalizedScores,
    rostersByMemberId,
  });
}
