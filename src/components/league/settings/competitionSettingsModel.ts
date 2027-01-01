import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import { MAX_AFL_SEASON_ROUND } from '@/lib/leagues/competitionRuleConstants';
import type { LeagueFixtureGenerationMode } from '@/types/leagues';

import { formatLeagueTime } from '@/lib/leagueTime';

import type { UnsavedChange } from './useReportUnsaved';

export type CompetitionRules = {
  seasonStartAflRound: number;
  regularSeasonRounds: number;
  finalsTeams: 0 | 4 | 6 | 8;
  fixtureGenerationMode: 'AUTOMATIC' | 'MANUAL';
  lockPolicy: 'INDIVIDUAL_GAME_START' | 'THURSDAY_7PM_AEST';
  interchangeSlots: number;
  standingsTieBreakCategory: FantasyCategoryKey;
  excludedAflRounds: number[];
};

export type CompetitionSnapshot = {
  canManage: boolean;
  teamCount: number;
  maxTeams: number;
  rosterSize: number;
  categories: FantasyCategoryKey[];
  status: string;
  fixtureVersion: number;
  publishedAt: string | null;
  rules: CompetitionRules;
  teams: Array<{ id: string; teamName: string; draftSlot: number | null }>;
  rounds: Array<{
    id: string;
    round: number;
    aflRound: number | null;
    phase: 'REGULAR' | 'FINALS';
    status: string;
    startsAt: string | null;
    fallbackLockAt: string | null;
    matchups: Array<{
      id: string;
      bracketKey: string | null;
      homeMemberId: string | null;
      awayMemberId: string | null;
      byeMemberId: string | null;
      homeTeam: string | null;
      awayTeam: string | null;
      byeTeam: string | null;
    }>;
  }>;
  audit: Array<{ id: string; eventType: string; actorTeamName: string | null; createdAt: string }>;
};

export type FixtureDraft = {
  matchupId: string | null;
  homeMemberId: string;
  awayMemberId: string;
  byeMemberId: string;
};

export interface FixtureSwap {
  outgoingMemberId: string;
  incomingMemberId: string;
}

/**
 * The swap that would make room for a row's one changed team, when that team already has a fixture
 * in the round. Null once the round has started, when teams can no longer be swapped.
 */
export function findFixtureSwap(
  round: CompetitionSnapshot['rounds'][number],
  draft: FixtureDraft
): FixtureSwap | null {
  if (round.status === 'LOCKED' || (round.startsAt && new Date(round.startsAt) <= new Date())) {
    return null;
  }
  const saved = round.matchups.find(({ id }) => id === draft.matchupId);
  if (!saved) return null;
  const changed = (['homeMemberId', 'awayMemberId', 'byeMemberId'] as const).filter(
    (slot) => (saved[slot] ?? '') !== draft[slot]
  );
  if (changed.length !== 1) return null;
  const outgoingMemberId = saved[changed[0]];
  const incomingMemberId = draft[changed[0]];
  const playsElsewhere = round.matchups.some(
    (matchup) =>
      matchup.id !== saved.id &&
      [matchup.homeMemberId, matchup.awayMemberId, matchup.byeMemberId].includes(incomingMemberId)
  );
  return outgoingMemberId && incomingMemberId && playsElsewhere
    ? { outgoingMemberId, incomingMemberId }
    : null;
}

export interface CompetitionSettingsPanelProps {
  leagueId: string;
  currentUserId?: string;
  fixtureGenerationMode: LeagueFixtureGenerationMode;
  /** `saved` when the mode came from the server, not from the coach. */
  onFixtureGenerationModeChange: (mode: LeagueFixtureGenerationMode, saved?: boolean) => void;
  onUnsavedChange?: UnsavedChange;
}

/** Entries in the excluded-rounds box that are not an AFL round (1 to 24), as typed. */
export function invalidExcludedRounds(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(
      (entry) =>
        entry !== '' && !(/^[1-9]\d*$/.test(entry) && Number(entry) <= MAX_AFL_SEASON_ROUND)
    );
}

export function parseExcludedRounds(value: string) {
  return [
    ...new Set(
      value
        .split(',')
        .map((entry) => Number.parseInt(entry.trim(), 10))
        .filter((round) => Number.isInteger(round) && round > 0)
    ),
  ].sort((left, right) => left - right);
}

export function formatDate(value: string | null) {
  if (!value) return 'Pending official AFL fixture data';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Pending official AFL fixture data'
    : formatLeagueTime(date, undefined);
}

export function isAbortError(error: unknown) {
  return error instanceof Error && error.name === 'AbortError';
}

/** What the competition endpoint returns for a PUT, POST or PATCH. */
export type CompetitionMutationResponse = {
  success?: boolean;
  error?: string;
  details?: string[];
  data: { rules: CompetitionRules; fixtureVersion: number };
};
