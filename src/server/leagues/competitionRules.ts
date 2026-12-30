import { isFantasyCategoryKey, type FantasyCategoryKey } from '@/types/fantasyCategories';
import {
  MAX_AFL_SEASON_ROUND,
  MAX_COMPETITION_TEAMS,
  MIN_COMPETITION_TEAMS,
  SUPPORTED_FINALS_TEAM_COUNTS,
} from '@/lib/leagues/competitionRuleConstants';

import type { LeagueFixtureGenerationMode } from '@/types/leagues';

import { totalActiveLineupSlots } from './lineupSettings';
import type { LineupSlotSettings } from './scoringTypes';

export {
  MAX_AFL_SEASON_ROUND,
  MAX_COMPETITION_TEAMS,
  MIN_COMPETITION_TEAMS,
  SUPPORTED_FINALS_TEAM_COUNTS,
};

export type CompetitionLockPolicy = 'INDIVIDUAL_GAME_START' | 'THURSDAY_7PM_AEST';
export type CompetitionRulesIssueCode =
  | 'TEAM_COUNT'
  | 'REGULAR_SEASON_ROUNDS'
  | 'UNBALANCED_BYES'
  | 'FINALS_TEAMS'
  | 'TIE_BREAK_CATEGORY'
  | 'INTERCHANGE_COUNT'
  | 'ROSTER_CAPACITY'
  | 'AFL_START_ROUND';

export type CompetitionRules = {
  seasonStartAflRound: number;
  regularSeasonRounds: number;
  finalsTeams: (typeof SUPPORTED_FINALS_TEAM_COUNTS)[number];
  fixtureGenerationMode: LeagueFixtureGenerationMode;
  /** THURSDAY_7PM_AEST locks at Thursday 7:00 pm Australia/Sydney, whatever the league's display timezone. */
  lockPolicy: CompetitionLockPolicy;
  interchangeSlots: number;
  standingsTieBreakCategory: FantasyCategoryKey;
  excludedAflRounds: number[];
};

export interface CompetitionRulesIssue {
  code: CompetitionRulesIssueCode;
  message: string;
}

export interface CompetitionRulesValidationInput {
  rules: CompetitionRules;
  teamCount: number;
  categories: readonly FantasyCategoryKey[];
  lineupSlots: LineupSlotSettings;
  /** Every spot on a roster, bench included (`getLeagueRosterCapacity`), not `rosterSize` alone. */
  rosterCapacity: number;
}

export const DEFAULT_COMPETITION_RULES: CompetitionRules = {
  seasonStartAflRound: 1,
  regularSeasonRounds: 11,
  finalsTeams: 0,
  fixtureGenerationMode: 'AUTOMATIC',
  lockPolicy: 'INDIVIDUAL_GAME_START',
  interchangeSlots: 3,
  standingsTieBreakCategory: 'goals',
  excludedAflRounds: [],
};

function asPositiveInteger(value: unknown, fallback: number) {
  const normalized = typeof value === 'number' ? String(value) : String(value ?? '').trim();
  if (!/^[1-9]\d*$/.test(normalized)) return fallback;

  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

function asNonNegativeInteger(value: unknown, fallback: number) {
  const normalized = typeof value === 'number' ? String(value) : String(value ?? '').trim();
  if (!/^(0|[1-9]\d*)$/.test(normalized)) return fallback;

  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

function isFinalsTeamCount(value: unknown): value is CompetitionRules['finalsTeams'] {
  return typeof value === 'number' && SUPPORTED_FINALS_TEAM_COUNTS.includes(value as 0 | 4 | 6 | 8);
}

function normalizeExcludedAflRounds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];

  return [
    ...new Set(
      value
        .map((round) => asPositiveInteger(round, 0))
        .filter((round): round is number => round > 0 && round <= MAX_AFL_SEASON_ROUND)
    ),
  ].sort((left, right) => left - right);
}

/** Rules saved before the settings PUT stored objects were written as a double-encoded JSON string. */
function parseStoredRules(input: unknown): unknown {
  if (typeof input !== 'string') return input;
  try {
    return JSON.parse(input) as unknown;
  } catch {
    return null;
  }
}

export function normalizeCompetitionRules(
  input: unknown,
  fallbackCategory: FantasyCategoryKey
): CompetitionRules {
  const parsed = parseStoredRules(input);
  const source =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Partial<CompetitionRules>)
      : {};
  const seasonStartAflRound = asPositiveInteger(
    source.seasonStartAflRound,
    DEFAULT_COMPETITION_RULES.seasonStartAflRound
  );
  const regularSeasonRounds = asPositiveInteger(
    source.regularSeasonRounds,
    DEFAULT_COMPETITION_RULES.regularSeasonRounds
  );
  const interchangeSlots = asNonNegativeInteger(
    source.interchangeSlots,
    DEFAULT_COMPETITION_RULES.interchangeSlots
  );

  return {
    seasonStartAflRound,
    regularSeasonRounds,
    finalsTeams: isFinalsTeamCount(source.finalsTeams)
      ? source.finalsTeams
      : DEFAULT_COMPETITION_RULES.finalsTeams,
    fixtureGenerationMode:
      source.fixtureGenerationMode === 'MANUAL'
        ? 'MANUAL'
        : DEFAULT_COMPETITION_RULES.fixtureGenerationMode,
    lockPolicy:
      source.lockPolicy === 'THURSDAY_7PM_AEST'
        ? 'THURSDAY_7PM_AEST'
        : DEFAULT_COMPETITION_RULES.lockPolicy,
    interchangeSlots,
    standingsTieBreakCategory: isFantasyCategoryKey(source.standingsTieBreakCategory)
      ? source.standingsTieBreakCategory
      : fallbackCategory,
    excludedAflRounds: normalizeExcludedAflRounds(source.excludedAflRounds),
  };
}

export function isBalancedByeSeason(teamCount: number, regularSeasonRounds: number) {
  return teamCount % 2 === 0 || regularSeasonRounds % teamCount === 0;
}

export function getEqualByeRoundHelp(teamCount: number) {
  return `With ${teamCount} teams, automatic fixtures need a multiple of ${teamCount} regular-season rounds so every team receives the same number of fantasy byes.`;
}

export function validateCompetitionRules({
  rules,
  teamCount,
  categories,
  lineupSlots,
  rosterCapacity,
}: CompetitionRulesValidationInput): CompetitionRulesIssue[] {
  const issues: CompetitionRulesIssue[] = [];

  if (teamCount < MIN_COMPETITION_TEAMS || teamCount > MAX_COMPETITION_TEAMS) {
    issues.push({
      code: 'TEAM_COUNT',
      message: `Competitions require between ${MIN_COMPETITION_TEAMS} and ${MAX_COMPETITION_TEAMS} teams.`,
    });
  }

  if (
    !Number.isInteger(rules.seasonStartAflRound) ||
    rules.seasonStartAflRound < 1 ||
    rules.seasonStartAflRound > MAX_AFL_SEASON_ROUND
  ) {
    issues.push({
      code: 'AFL_START_ROUND',
      message: `Choose an AFL round between 1 and ${MAX_AFL_SEASON_ROUND} for the start of the fantasy season.`,
    });
  }

  if (!Number.isInteger(rules.regularSeasonRounds) || rules.regularSeasonRounds < 1) {
    issues.push({
      code: 'REGULAR_SEASON_ROUNDS',
      message: 'Choose at least one regular-season round.',
    });
  }

  const finalsRoundCount =
    rules.finalsTeams === 4 ? 2 : rules.finalsTeams === 6 ? 3 : rules.finalsTeams === 8 ? 4 : 0;
  const requiredPlayableRounds = rules.regularSeasonRounds + finalsRoundCount;
  const excludedRounds = new Set(rules.excludedAflRounds);
  let availablePlayableRounds = 0;
  for (let aflRound = rules.seasonStartAflRound; aflRound <= MAX_AFL_SEASON_ROUND; aflRound += 1) {
    if (!excludedRounds.has(aflRound)) availablePlayableRounds += 1;
  }
  if (requiredPlayableRounds > availablePlayableRounds) {
    issues.push({
      code: 'REGULAR_SEASON_ROUNDS',
      message: `The regular season, finals, and excluded weeks must fit by AFL Round ${MAX_AFL_SEASON_ROUND}.`,
    });
  }

  if (
    rules.fixtureGenerationMode === 'AUTOMATIC' &&
    teamCount >= MIN_COMPETITION_TEAMS &&
    !isBalancedByeSeason(teamCount, rules.regularSeasonRounds)
  ) {
    issues.push({
      code: 'UNBALANCED_BYES',
      message: getEqualByeRoundHelp(teamCount),
    });
  }

  if (!SUPPORTED_FINALS_TEAM_COUNTS.includes(rules.finalsTeams)) {
    issues.push({
      code: 'FINALS_TEAMS',
      message: 'Finals must use 0, 4, 6, or 8 teams.',
    });
  } else if (rules.finalsTeams > teamCount) {
    issues.push({
      code: 'FINALS_TEAMS',
      message: 'Finals teams cannot exceed the number of teams in the league.',
    });
  }

  if (!categories.includes(rules.standingsTieBreakCategory)) {
    issues.push({
      code: 'TIE_BREAK_CATEGORY',
      message: 'Choose one of this league’s scoring categories as the standings tie-breaker.',
    });
  }

  if (!Number.isInteger(rules.interchangeSlots) || rules.interchangeSlots < 0) {
    issues.push({
      code: 'INTERCHANGE_COUNT',
      message: 'Interchange slots must be a whole number of zero or more.',
    });
  }

  const lineupTotal = totalActiveLineupSlots(lineupSlots) + rules.interchangeSlots;
  if (lineupTotal > rosterCapacity) {
    issues.push({
      code: 'ROSTER_CAPACITY',
      message: `The lineup and interchange need ${lineupTotal} players, and a roster holds ${rosterCapacity}. Raise the roster limits or use fewer lineup or interchange spots.`,
    });
  }

  return issues;
}

export function isCommissioner(input: { role?: string | null; isCoCommissioner?: boolean | null }) {
  return input.role === 'OWNER' || input.isCoCommissioner === true;
}
