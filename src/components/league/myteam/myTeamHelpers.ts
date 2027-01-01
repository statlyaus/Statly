import type { ClubRecord } from '@/components/league/noLosers/noLosersDisplay';
import { ordinal } from '@/lib/formatters';
import { formatLeagueTime } from '@/lib/leagueTime';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import type { LineupSlotSettings } from '@/server/leagues/scoringTypes';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';
import type { CategoryDirection } from '@/types/leagues';

import {
  DEFAULT_LINEUP_BUILDER_SLOTS,
  type LineupAssignment,
  type LineupFieldSpot,
} from '../matchups/lineupBuilderTypes';
import type { MyTeamSquadPlayer } from './myTeamLineup';
import type { TeamSymbolFraming } from '@/lib/teamSymbol';

/** On the ground, or as tables. Each browser remembers which. */
export type TeamView = 'field' | 'list';
export const TEAM_VIEW_KEY = 'statly.myTeam.view';

export type LockState =
  'OPEN' | 'LOCKED' | 'PUBLISHED_PENDING' | 'NO_MATCHUP' | 'TIMING_UNAVAILABLE';

export interface RoundSummary {
  round: number;
  aflRound: number | null;
  status: string;
  startsAt: string | null;
  lockAt: string | null;
  lockState: Exclude<LockState, 'TIMING_UNAVAILABLE'>;
}

export interface SquadPlayer extends MyTeamSquadPlayer {
  opponent?: string | null;
  isHome?: boolean | null;
  bye?: boolean;
  /** No Losers leagues only: the player's club's season W-L-D from stored results (BR-42). */
  clubRecord?: ClubRecord | null;
  /** The injury list's entry, shown even when the player can still be picked (a Test listing). */
  injury: { label: string; blocksSelection: boolean } | null;
  /** Why he cannot be dropped now: his game in the round being played has started. */
  dropLockedReason?: string | null;
  /** Set for `departedPlayers`: he was locked in this round's lineup when he left the squad. */
  departed?: boolean;
}

export interface TeamSummary {
  memberId: string;
  teamName: string;
  logoUrl: string | null;
  /** Only when the owner moved or zoomed the symbol in team settings. */
  logoFraming?: TeamSymbolFraming;
  record: { wins: number; losses: number; draws: number } | null;
  rank: number | null;
  teams: number | null;
}

export interface LineupAutosubEntry {
  id: string;
  outgoingPlayerId: string;
  outgoingPlayerName: string | null;
  replacementPlayerId: string;
  replacementPlayerName: string | null;
  outgoingSlot: string;
  outgoingSlotIndex: number;
  interchangeSlotIndex: number;
  reason: string;
  resolvedAt: string;
}

export interface MatchupComparisonCategory {
  key: FantasyCategoryKey;
  label: string;
  shortLabel: string;
  direction: CategoryDirection;
  yourValue: number | null;
  opponentValue: number | null;
  result?: 'won' | 'lost' | 'drawn' | 'pending';
}

export interface MatchupComparison {
  mode: 'open' | 'live';
  opponentName: string;
  bothForfeited?: boolean;
  categories: MatchupComparisonCategory[];
}

export interface MyTeamData {
  requestedRound: number;
  savedRound: number | null;
  carriedFromRound: number | null;
  /** Set when no lineup is saved: where the default lineup in `players` came from. */
  defaultSource?: 'CARRIED' | 'AUTO' | null;
  players: Array<{ playerId: string; slot: string; slotIndex: number; lockedAt: string | null }>;
  autosubs?: LineupAutosubEntry[];
  rosterPlayers: SquadPlayer[];
  /** No longer in the squad, but they keep the spot they were locked in; never on the bench. */
  departedPlayers?: SquadPlayer[];
  rounds: RoundSummary[];
  playerStats: LeaguePlayerStatDatasetDto | null;
  matchupComparison?: MatchupComparison | null;
  lineupSlots: LineupSlotSettings;
  interchangeSlots: number;
  lockPolicy: string;
  setupRequired: boolean;
  canManageCompetition: boolean;
  team?: TeamSummary | null;
  opponentTeam?: TeamSummary | null;
  context: {
    round: number;
    aflRound: number | null;
    startsAt: string | null;
    lockAt: string | null;
    lockState: LockState;
    matchupId?: string | null;
    opponent: { id: string; teamName: string } | null;
  } | null;
}

/** Another coach's team, shown with nothing to change and a Trade button for each player. */
export interface ViewedTeam {
  memberId: string;
  teamName: string;
  coachName?: string;
}

/** What the manager is in the middle of: moving a lineup player, filling a spot, or placing a bench player. */
export type Selection =
  | { kind: 'spot'; spot: LineupFieldSpot; playerId: string | null }
  | { kind: 'bench'; playerId: string };
export type SaveState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: Date }
  | { kind: 'error'; message: string };

const ACTIVE_SLOTS = new Set(['FWD', 'DEF', 'MID', 'RUC', 'UTIL', 'INTERCHANGE']);

export function toAssignments(players: MyTeamData['players']): LineupAssignment[] {
  return players
    .filter((player) => ACTIVE_SLOTS.has(player.slot) && Number.isInteger(player.slotIndex))
    .map((player) => ({
      playerId: player.playerId,
      slot: player.slot as LineupAssignment['slot'],
      slotIndex: player.slotIndex,
      lockedAt: player.lockedAt,
    }));
}

export function serialize(assignments: readonly LineupAssignment[]): string {
  return JSON.stringify(
    [...assignments]
      .map(({ playerId, slot, slotIndex }) => ({ playerId, slot, slotIndex }))
      .sort((left, right) =>
        `${left.slot}${left.slotIndex}`.localeCompare(`${right.slot}${right.slotIndex}`)
      )
  );
}

export function normalizeSlots(input: unknown): LineupSlotSettings {
  const source = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const read = (slot: keyof LineupSlotSettings) => {
    const value = source[slot];
    return typeof value === 'number' && Number.isInteger(value) && value >= 0
      ? value
      : DEFAULT_LINEUP_BUILDER_SLOTS[slot];
  };
  return {
    FWD: read('FWD'),
    DEF: read('DEF'),
    MID: read('MID'),
    RUC: read('RUC'),
    UTIL: read('UTIL'),
  };
}

/** In the coach's own time zone, unlike the league times beside it. */
export function formatGameTime(value: string | null | undefined, timeZone?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-AU', {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(date);
}

/** "v GWS · Sat 7:30 pm", in the coach's own time zone. */
export function gameText(
  player: Pick<SquadPlayer, 'bye' | 'opponent' | 'isHome' | 'gameStartsAt'>,
  timeZone?: string
): string {
  if (player.bye) return 'Bye';
  const opponent = player.opponent
    ? `${player.isHome === false ? '@' : 'v'} ${getTeamAbbreviation(player.opponent)}`
    : null;
  const when = formatGameTime(player.gameStartsAt, timeZone);
  return [opponent, when].filter(Boolean).join(' · ') || 'Fixture TBC';
}

export function formatWhen(value: string | null | undefined, timeZone?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return formatLeagueTime(date, timeZone);
}

/** Always one decimal, so a column's numbers line up. */
export function formatStat(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '–';
  return value.toFixed(1);
}

export { ordinal };

export function describeRecord(team: TeamSummary | null | undefined): string | null {
  if (!team?.record) return null;
  const { wins, losses, draws } = team.record;
  const record = `${wins}–${losses}${draws ? `–${draws}` : ''}`;
  return team.rank ? `${record} · ${ordinal(team.rank)}` : record;
}

export function roundStateLabel(summary: RoundSummary, now: Date): string {
  if (summary.lockState === 'NO_MATCHUP') return 'No matchup';
  if (summary.status === 'FINAL') return 'Final';
  if (summary.lockState === 'LOCKED') return 'Locked';
  if (summary.lockState === 'PUBLISHED_PENDING') return 'Dates pending';
  if (summary.startsAt && new Date(summary.startsAt) <= now) return 'Live';
  return 'Open';
}

export function groupSpots(spots: readonly LineupFieldSpot[]) {
  const groups: Array<{ slot: LineupFieldSpot['slot']; spots: LineupFieldSpot[] }> = [];
  for (const spot of spots) {
    const group = groups.at(-1);
    if (group?.slot === spot.slot) group.spots.push(spot);
    else groups.push({ slot: spot.slot, spots: [spot] });
  }
  return groups;
}
