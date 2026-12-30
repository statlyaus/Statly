import type { DraftPickOwnershipEntry } from '@/lib/draftPickOwnership';
import type { DraftScheduleValue } from '@/lib/draftSchedule';
import {
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
  normalizeDraftPickOrderMode,
  type DraftPickOrderMode,
  type DraftPositionLimits,
} from '@/lib/draftSettings';
import type { DraftOrderTeam } from '@/server/draft/draftOrderCommands';
import type { DraftOperationalReadiness } from '@/types/draftReadiness';
import type { League, LeagueMember } from '@/types/leagues';

export interface DraftParticipant {
  userId: string;
  memberId: string;
  displayName: string;
  draftOrder: number;
  isOwner: boolean;
}

export interface DraftManagerProps {
  league: League;
  members: LeagueMember[];
  currentUserId?: string;
  onOpenPlayersResearch?: () => void;
  onDraftCreated?: (draftId: string) => void;
  onJoinDraftRoom?: (draftId: string) => void;
}

export interface DraftSettings {
  scheduledTime: string;
  draftType: 'snake' | 'linear';
  timePerPick: number;
  overnightPauseStartHour?: number | null;
  overnightPauseEndHour?: number | null;
  timeZone: string;
  enableReminders: boolean;
  pickOrder: DraftPickOrderMode;
  positionLimits: DraftPositionLimits;
}

export interface ExistingDraft {
  id: string;
  status: 'SCHEDULED' | 'LOBBY' | 'COUNTDOWN' | 'LIVE' | 'PAUSED' | 'COMPLETED';
  startAt: string;
  createdAt: string;
  pickOrder: DraftPickOrderMode;
  totalRounds: number;
  /** The drafting teams in order; empty until the league's draft has been read back. */
  order: DraftOrderTeam[];
  /** Per-round pick ownership overrides from pre-draft pick swaps. */
  pickOwnerships: DraftPickOwnershipEntry[];
}

export interface DraftResponseShape {
  id: string;
  status?: string | null;
  startAt?: string | null;
  scheduledTime?: string | null;
  createdAt?: string | null;
  pickOrder?: string | null;
  totalPicks?: number | null;
  totalRounds?: number | null;
  order?: DraftOrderTeam[] | null;
  pickOwnerships?: DraftPickOwnershipEntry[] | null;
  leagueId?: string | null;
  league?: { id?: string | null } | null;
}

export interface LeagueDraftReadModel {
  draft?: DraftResponseShape | null;
  draftReadiness?: DraftOperationalReadiness | null;
}

export const DRAFT_START_OFFSET_MS = 10 * 60 * 1000;
export const MINIMUM_DRAFT_START_OFFSET_MS = 5 * 60 * 1000;

export const DRAFT_STATUSES = new Set([
  'SCHEDULED',
  'LOBBY',
  'COUNTDOWN',
  'LIVE',
  'PAUSED',
  'COMPLETED',
]);

export function getMinimumDraftStartDate(): Date {
  return new Date(Date.now() + MINIMUM_DRAFT_START_OFFSET_MS);
}

export function toDraftScheduleValue(settings: Pick<DraftSettings, 'scheduledTime' | 'timeZone'>) {
  return {
    date: settings.scheduledTime.split('T')[0] ?? '',
    time: settings.scheduledTime.split('T')[1]?.slice(0, 5) ?? '',
    timeZone: settings.timeZone,
  } satisfies DraftScheduleValue;
}

/** Keeps a half-filled schedule: the time box is blank for a moment while someone types in it. */
export function toScheduledTime(value: DraftScheduleValue): string {
  return value.date || value.time ? `${value.date}T${value.time}` : '';
}

export function normalizeExistingDraftStatus(
  status: string | null | undefined
): ExistingDraft['status'] {
  const normalized = status?.toUpperCase();
  return DRAFT_STATUSES.has(normalized ?? '')
    ? (normalized as ExistingDraft['status'])
    : 'SCHEDULED';
}

export function toExistingDraft(draft: DraftResponseShape): ExistingDraft {
  const startAt =
    draft.startAt ?? draft.scheduledTime ?? draft.createdAt ?? new Date().toISOString();
  const order = draft.order ?? [];
  const totalRounds =
    typeof draft.totalRounds === 'number' && draft.totalRounds > 0
      ? draft.totalRounds
      : typeof draft.totalPicks === 'number' && order.length > 0
        ? Math.floor(draft.totalPicks / order.length)
        : 0;

  return {
    id: draft.id,
    status: normalizeExistingDraftStatus(draft.status),
    startAt,
    createdAt: draft.createdAt ?? startAt,
    pickOrder: normalizeDraftPickOrderMode(draft.pickOrder),
    totalRounds,
    order,
    pickOwnerships: Array.isArray(draft.pickOwnerships) ? draft.pickOwnerships : [],
  };
}

export function shuffleMembers(orderedMembers: LeagueMember[]): LeagueMember[] {
  const shuffled = [...orderedMembers];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function getOrderedDraftMembers(input: {
  members: LeagueMember[];
  draftOrderMembers: LeagueMember[];
  draftSettings: DraftSettings;
  draftOrderRandomized: boolean;
}): LeagueMember[] {
  const orderedMembers =
    input.draftOrderMembers.length === input.members.length
      ? input.draftOrderMembers
      : input.members;

  if (input.draftSettings.pickOrder === 'random' && !input.draftOrderRandomized) {
    return shuffleMembers(orderedMembers);
  }

  return orderedMembers;
}

export function buildDraftParticipants(input: {
  orderedMembers: LeagueMember[];
  league: League;
}): DraftParticipant[] {
  return input.orderedMembers.map((member, index) => ({
    userId: member.userId,
    memberId: member.id,
    displayName: member.teamName || `Team ${index + 1}`,
    draftOrder: index + 1,
    isOwner: member.userId === input.league.ownerId,
  }));
}

export function buildDraftCreatePayload(input: {
  league: League;
  members: LeagueMember[];
  draftSettings: DraftSettings;
  participants: DraftParticipant[];
}) {
  return {
    name: `${input.league.name} Draft`,
    leagueId: input.league.id,
    leagueSize: input.members.length,
    draftType: input.draftSettings.draftType,
    timePerPick: input.draftSettings.timePerPick,
    overnightPauseStartHour: input.draftSettings.overnightPauseStartHour ?? null,
    overnightPauseEndHour: input.draftSettings.overnightPauseEndHour ?? null,
    scheduledTime: input.draftSettings.scheduledTime,
    timeZone: input.draftSettings.timeZone,
    enableReminders: input.draftSettings.enableReminders,
    pickOrder: input.draftSettings.pickOrder,
    positionLimits: input.draftSettings.positionLimits,
    rosterSize: getRosterSizeFromPositionLimits(input.draftSettings.positionLimits),
    benchSize: getBenchSizeFromPositionLimits(input.draftSettings.positionLimits),
    leagueData: {
      name: input.league.name,
      maxTeams: input.league.maxTeams,
      categories: input.league.categories,
      ownerId: input.league.ownerId,
    },
    participants: input.participants,
  } as const;
}
