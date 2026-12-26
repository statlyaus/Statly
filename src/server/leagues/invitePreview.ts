import 'server-only';

import type { PrismaClient } from '@prisma/client';

import { matchCategoryPreset, type CategoryPresetId } from '@/lib/leagues/categoryPresets';
import { normalizeCategoryDirections } from '@/lib/leagues/categoryDirections';
import { prisma as defaultPrisma } from '@/lib/prisma';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import {
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import {
  LEAGUE_CONSTRAINTS,
  type CategoryDirection,
  type LeagueFormat,
  type LeagueScoringMode,
  type MigrationLegacyBadge,
  type MigrationSlotSummary,
} from '@/types/leagues';

import { isActivePrismaMembership } from './activeMembership';
import { hasDraftStarted } from './draftStarted';
import { isLeagueAtCapacity } from './leagueCapacity';

export type InviteJoinStatus = 'open' | 'full' | 'draft_started' | 'competition_published';

export interface PublicLeagueInvitePreview {
  leagueName: string;
  inviteCode: string;
  maxTeams: number;
  memberCount: number;
  /** Spots free for a new team; imported teams nobody has claimed hold theirs. */
  openSpots: number;
  joinStatus: InviteJoinStatus;
  scoringMode: LeagueScoringMode;
  leagueFormat: LeagueFormat;
  categories: FantasyCategoryKey[];
  categoryDirections: Record<FantasyCategoryKey, CategoryDirection>;
  presetId: CategoryPresetId | null;
  presetName: string | null;
  presetTagline: string | null;
  draftDate: string | null;
  timeZone: string;
  slots: MigrationSlotSummary[];
}

function normalizeInviteCode(raw: string): string {
  return raw.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

export async function getLeagueInvitePreview(
  rawCode: string,
  client: Pick<PrismaClient, 'league'> = defaultPrisma
): Promise<PublicLeagueInvitePreview | null> {
  const inviteCode = normalizeInviteCode(rawCode);
  if (inviteCode.length !== LEAGUE_CONSTRAINTS.code.length) {
    return null;
  }

  const league = await client.league.findUnique({
    where: { inviteCode },
    select: {
      name: true,
      inviteCode: true,
      categoriesJson: true,
      settings: {
        select: {
          maxTeams: true,
          startAt: true,
          timeZone: true,
          scoringMode: true,
          leagueFormat: true,
          categoryDirectionsJson: true,
          competitionStatus: true,
          competitionPublishedAt: true,
        },
      },
      members: {
        select: {
          isActive: true,
          status: true,
        },
      },
      migrationSlots: {
        where: { status: { in: ['UNCLAIMED', 'CLAIMED'] } },
        orderBy: [{ prevFinishRank: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          teamName: true,
          placeholderCoach: true,
          prevFinishRank: true,
          legacyBadge: true,
          status: true,
        },
      },
      drafts: {
        ...ACTIVE_SEASON_DRAFT,
        select: {
          id: true,
          status: true,
          startedAt: true,
          lobbyStatus: true,
          _count: { select: { picks: true } },
        },
      },
    },
  });

  if (!league) return null;

  const activeMembers = league.members.filter(isActivePrismaMembership);
  const unclaimedCount = league.migrationSlots.filter(
    ({ status }) => status === 'UNCLAIMED'
  ).length;
  const maxTeams = league.settings?.maxTeams ?? 12;
  const draft = activeSeasonDraftOf(league);

  let joinStatus: InviteJoinStatus = 'open';
  if (hasDraftStarted(draft)) {
    joinStatus = 'draft_started';
  } else if (
    league.settings &&
    (league.settings.competitionPublishedAt || league.settings.competitionStatus !== 'SETUP')
  ) {
    joinStatus = 'competition_published';
  } else if (isLeagueAtCapacity({ activeMemberCount: activeMembers.length, maxTeams })) {
    joinStatus = 'full';
  }

  const categories = normalizeFantasyCategoryKeys(
    league.categoriesJson,
    REAL_DATA_NINE_CATEGORY_PRESET
  );
  const categoryDirections = normalizeCategoryDirections(
    categories,
    league.settings?.categoryDirectionsJson
  );
  const matchedPreset = matchCategoryPreset(categories, categoryDirections);

  const scoringMode: LeagueScoringMode =
    league.settings?.scoringMode === 'H2H_MOST_CATEGORIES'
      ? 'H2H_MOST_CATEGORIES'
      : 'H2H_EACH_CATEGORY';
  const leagueFormat: LeagueFormat =
    league.settings?.leagueFormat === 'BLOODSUCKER' || league.settings?.leagueFormat === 'NO_LOSERS'
      ? league.settings.leagueFormat
      : 'STANDARD';

  const slots: MigrationSlotSummary[] = league.migrationSlots.map((slot) => ({
    id: slot.id,
    teamName: slot.teamName,
    placeholderCoach: slot.placeholderCoach ?? null,
    prevFinishRank: slot.prevFinishRank ?? null,
    legacyBadge: (slot.legacyBadge as MigrationLegacyBadge | null) ?? null,
    status: slot.status === 'CLAIMED' ? 'CLAIMED' : 'UNCLAIMED',
  }));

  return {
    leagueName: league.name,
    inviteCode: league.inviteCode,
    maxTeams,
    memberCount: activeMembers.length,
    openSpots: Math.max(maxTeams - activeMembers.length - unclaimedCount, 0),
    joinStatus,
    scoringMode,
    leagueFormat,
    categories,
    categoryDirections,
    presetId: matchedPreset?.id ?? null,
    presetName: matchedPreset?.name ?? null,
    presetTagline: matchedPreset?.tagline ?? null,
    draftDate: league.settings?.startAt?.toISOString() ?? null,
    timeZone: league.settings?.timeZone ?? 'Australia/Melbourne',
    slots,
  };
}
