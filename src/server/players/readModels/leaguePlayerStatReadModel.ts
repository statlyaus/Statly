import {
  readPerGameValue,
  readPlayerSeasonStatAverage,
  readSeasonRatioTotals,
} from '@/lib/players/readPerGameValue';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import {
  FANTASY_CATEGORIES,
  normalizeFantasyCategoryKeys,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import {
  LEAGUE_PLAYER_STAT_BASIS,
  LEAGUE_PLAYER_STAT_PERIOD,
  type LeaguePlayerStatDatasetDto,
  type LeaguePlayerStatLineDto,
} from '@/types/leaguePlayerStats';
import type { CategoryDirection } from '@/types/leagues';
import type { Player } from '@/types/players';

export { readPerGameValue, readPlayerSeasonStatAverage };

export interface LeaguePlayerStatReadModelOptions {
  categories: readonly FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  season?: number | null;
}

export interface LeaguePlayerStatSeasonOptions {
  selectedSeason: number;
  availableSeasons: number[];
}

export interface LeaguePlayerStatTarget {
  id: string;
  name: string;
  club?: string | null;
  team?: string | null;
}

function getAvailableSeasons(players: readonly Player[]): number[] {
  const seasons = new Set<number>();

  for (const player of players) {
    for (const [rawSeason, source] of Object.entries(player.statsBySeason ?? {})) {
      const season = Number(rawSeason);
      if (Number.isInteger(season) && season > 0 && source.games > 0) seasons.add(season);
    }
  }

  return Array.from(seasons).sort((a, b) => b - a);
}

function latestDataThrough(players: readonly Player[], season: number): string | null {
  let latest: { value: string; timestamp: number } | null = null;

  for (const player of players) {
    const value = player.statsBySeason?.[String(season)]?.dataThrough;
    if (!value) continue;

    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp)) continue;
    if (!latest || timestamp > latest.timestamp) latest = { value, timestamp };
  }

  return latest?.value ?? null;
}

export function getLeaguePlayerStatSeasonOptions(
  players: readonly Player[],
  requestedSeason?: number | null
): LeaguePlayerStatSeasonOptions {
  const availableSeasons = getAvailableSeasons(players);
  const currentSeason = new Date().getFullYear();
  const fallbackSeason = availableSeasons[0] ?? currentSeason;
  const selectedSeason =
    requestedSeason && availableSeasons.includes(requestedSeason)
      ? requestedSeason
      : fallbackSeason;

  return { selectedSeason, availableSeasons };
}

export function projectLeaguePlayerStatLine(
  player: Player,
  categories: readonly FantasyCategoryKey[],
  season: number
): LeaguePlayerStatLineDto {
  const source = player.statsBySeason?.[String(season)];
  const values = Object.fromEntries(
    categories.map((category) => [category, source ? readPerGameValue(source, category) : null])
  );
  const ratioInputs = Object.fromEntries(
    categories.flatMap((category) => {
      const totals = source ? readSeasonRatioTotals(source, category) : null;
      return totals && totals.games > 0
        ? [
            [
              category,
              {
                numerator: totals.numerator / totals.games,
                denominator: totals.denominator / totals.games,
              },
            ],
          ]
        : [];
    })
  );

  return {
    gamesPlayed: source?.games ?? 0,
    values,
    ...(Object.keys(ratioInputs).length ? { ratioInputs } : {}),
  };
}

export function buildLeaguePlayerStatDataset(
  players: readonly Player[],
  options: LeaguePlayerStatReadModelOptions
): LeaguePlayerStatDatasetDto {
  const categories = normalizeFantasyCategoryKeys(options.categories, []);
  const directions = normalizeCategoryDirections(categories, options.categoryDirections);
  const { selectedSeason, availableSeasons } = getLeaguePlayerStatSeasonOptions(
    players,
    options.season
  );

  return {
    context: {
      basis: LEAGUE_PLAYER_STAT_BASIS,
      period: LEAGUE_PLAYER_STAT_PERIOD,
      season: selectedSeason,
      availableSeasons,
      dataThrough: latestDataThrough(players, selectedSeason),
    },
    columns: categories.map((key) => {
      const category = FANTASY_CATEGORIES[key];
      return {
        key,
        label: category.label,
        shortLabel: category.shortLabel ?? category.abbrev ?? category.label,
        format: category.format,
        direction: directions[key],
      };
    }),
    playersById: Object.fromEntries(
      players.map((player) => [
        player.id,
        projectLeaguePlayerStatLine(player, categories, selectedSeason),
      ])
    ),
  };
}

/**
 * The stat dataset for league players. Source and target ids are both the canonical `Player.id`,
 * so they join by id only: a name join would hand one Player's stats to a namesake row.
 */
export function buildLeaguePlayerStatDatasetForTargets(
  sourcePlayers: readonly Player[],
  targets: readonly LeaguePlayerStatTarget[],
  options: LeaguePlayerStatReadModelOptions
): LeaguePlayerStatDatasetDto {
  const sourceDataset = buildLeaguePlayerStatDataset(sourcePlayers, options);
  const emptyValues = () =>
    Object.fromEntries(sourceDataset.columns.map(({ key }) => [key, null] as const));

  return {
    ...sourceDataset,
    playersById: Object.fromEntries(
      targets.map((target) => [
        target.id,
        sourceDataset.playersById[target.id] ?? { gamesPlayed: 0, values: emptyValues() },
      ])
    ),
  };
}
