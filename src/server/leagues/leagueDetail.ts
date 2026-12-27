import 'server-only';

import { cache } from 'react';

import { logger } from '@/lib/logger';
import { inActiveSeason } from '@/server/leagues/activeSeason';
import { prisma } from '@/lib/prisma';
import { getLeagueDraftOperationalReadiness } from '@/server/draft/services/DraftReadinessService';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { getLeagueMembershipAccess, isActivePrismaMembership } from '@/server/leagues/membership';
import {
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { League, LeagueMember, LeagueMemberNotificationSettings } from '@/types/leagues';
import {
  DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
  type SocialNotificationPreferences,
} from '@/types/social';

import { normalizeCategoryDirections } from './categoryDirections';
import { normalizeLeagueFormat } from './leagueFormat';
import { normalizeLineupSlots } from './lineupSettings';

export type LeagueDetailSuccess = {
  ok: true;
  league: League | null;
  members: LeagueMember[];
};

export type LeagueDetailFailure = {
  ok: false;
  status: 401 | 403 | 404 | 500;
  error: string;
};

export type LeagueDetailResult = LeagueDetailSuccess | LeagueDetailFailure;

/** Read once per page render: the page and its title both ask for it. */
export const loadAuthorizedLeagueDetail = cache(async function loadAuthorizedLeagueDetail(
  leagueId: string,
  userId: string | null
): Promise<LeagueDetailResult> {
  if (!userId) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }

  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember) {
    return { ok: false, status: 403, error: 'Forbidden' };
  }

  return loadLeagueDetail(leagueId, userId);
});

async function loadLeagueDetail(
  leagueId: string,
  viewerUserId: string
): Promise<LeagueDetailResult> {
  try {
    const [prismaLeague, draftReadiness, waiverPriorityRows, unclaimedMigrationSlotCount] =
      await Promise.all([
        prisma.league.findUnique({
          where: { id: leagueId },
          include: {
            settings: true,
            members: {
              include: {
                user: { select: { displayName: true } },
              },
              orderBy: { joinedAt: 'asc' },
            },
            drafts: ACTIVE_SEASON_DRAFT,
          },
        }),
        getLeagueDraftOperationalReadiness(prisma, { leagueId }),
        prisma.waiverPriority.findMany({
          where: { leagueId, ...inActiveSeason(leagueId) },
          orderBy: { priority: 'asc' },
          select: { memberId: true },
        }),
        prisma.leagueMigrationSlot.count({ where: { leagueId, status: 'UNCLAIMED' } }),
      ]);

    if (prismaLeague) {
      const activeMembers = prismaLeague.members.filter(isActivePrismaMembership);
      const members = activeMembers.map((member) => ({
        id: member.id,
        leagueId: member.leagueId,
        userId: member.userId,
        managerName: member.user?.displayName?.trim() || undefined,
        teamName: member.teamName,
        teamLogoUrl: member.teamLogoUrl ?? undefined,
        teamLogoPositionX: member.teamLogoPositionX ?? undefined,
        teamLogoPositionY: member.teamLogoPositionY ?? undefined,
        teamLogoZoom: member.teamLogoZoom ?? undefined,
        ...(member.userId === viewerUserId
          ? {
              notificationSettings: parseStoredMemberNotificationSettings(
                member.notificationSettingsJson
              ),
            }
          : {}),
        isCoCommissioner: member.isCoCommissioner,
        joinedAt: member.joinedAt.toISOString(),
        isActive: true,
        role: member.userId === prismaLeague.ownerId ? 'owner' : 'member',
      })) satisfies LeagueMember[];

      logger.info('League retrieved from Prisma', {
        leagueId,
        memberCount: members.length,
      });

      const categories = normalizeLeagueCategories(prismaLeague.categoriesJson);
      const scoringMode = prismaLeague.settings?.scoringMode ?? 'H2H_EACH_CATEGORY';
      const fixtureGenerationMode = prismaLeague.settings?.fixtureGenerationMode ?? 'AUTOMATIC';
      const lineupSlots = normalizeLineupSlots(prismaLeague.settings?.lineupSlotsJson);
      const categoryDirections = normalizeCategoryDirections(
        categories,
        prismaLeague.settings?.categoryDirectionsJson
      );

      return {
        ok: true,
        league: {
          id: prismaLeague.id,
          name: prismaLeague.name,
          code: prismaLeague.inviteCode,
          ownerId: prismaLeague.ownerId,
          maxTeams: prismaLeague.settings?.maxTeams || 12,
          currentTeams: activeMembers.length,
          unclaimedMigrationSlotCount,
          status: toLeagueStatus(activeSeasonDraftOf(prismaLeague)?.status),
          type: 'private',
          description: `${prismaLeague.name} Fantasy League`,
          categories,
          draftDate: prismaLeague.settings?.startAt?.toISOString(),
          timeZone: prismaLeague.settings?.timeZone,
          draftType: prismaLeague.settings?.draftType?.toLowerCase() as League['draftType'],
          pickOrder: prismaLeague.settings?.pickOrder?.toLowerCase() as League['pickOrder'],
          waiverRule: 'rolling',
          scoringMode,
          fixtureGenerationMode,
          leagueFormat: normalizeLeagueFormat(prismaLeague.settings?.leagueFormat),
          lineupSlots,
          categoryDirections,
          scoringSettingsLockedAt: prismaLeague.settings?.scoringSettingsLockedAt?.toISOString(),
          draftReadiness,
          createdAt: prismaLeague.createdAt.toISOString(),
          tradeSettings: {
            tradeLimit: prismaLeague.settings?.tradeLimit ?? 10,
            tradeReview: toTradeReview(prismaLeague.settings?.tradeReviewMode),
            tradeDeadline: prismaLeague.settings?.tradeDeadline?.toISOString(),
            offerExpiryHours: prismaLeague.settings?.tradeOfferExpiryHours ?? 72,
            reviewHours: prismaLeague.settings?.tradeReviewHours ?? 24,
            vetoThreshold: prismaLeague.settings?.tradeVetoThreshold ?? 3,
          },
          waiverWire: {
            waiverOrder: waiverPriorityRows.map((row) => row.memberId),
            waiverPeriodHours: 24,
          },
        },
        members,
      };
    }

    logger.warn('League not found', { leagueId });
    return { ok: false, status: 404, error: 'League not found' };
  } catch (error) {
    logger.error('Failed to load league detail', {
      leagueId,
      error: {
        name: error instanceof Error ? error.name : 'Unknown',
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      },
    });
    return { ok: false, status: 500, error: 'Failed to fetch league details' };
  }
}

function toTradeReview(value: string | null | undefined): League['tradeSettings']['tradeReview'] {
  if (value === 'ADMIN') return 'admin';
  if (value === 'VETO') return 'veto';
  return 'none';
}

function toLeagueStatus(status: unknown): League['status'] {
  if (typeof status !== 'string') return 'preseason';

  // LIVE and PAUSED are both a draft under way; the league is only preseason before the draft starts.
  const normalized = status.toLowerCase();
  if (normalized === 'live' || normalized === 'paused' || normalized === 'active') return 'active';
  if (normalized === 'completed') return 'completed';
  return 'preseason';
}

function normalizeLeagueCategories(value: unknown): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(value, REAL_DATA_NINE_CATEGORY_PRESET);
}

function parseStoredMemberNotificationSettings(
  value: unknown
): LeagueMemberNotificationSettings | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;

  const settings = value as Record<string, unknown>;
  const rawSocial =
    settings.social && typeof settings.social === 'object' && !Array.isArray(settings.social)
      ? (settings.social as Record<string, unknown>)
      : null;

  const social: SocialNotificationPreferences | undefined = rawSocial
    ? {
        chatInApp:
          typeof rawSocial.chatInApp === 'boolean'
            ? rawSocial.chatInApp
            : DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES.chatInApp,
        boardPosts:
          typeof rawSocial.boardPosts === 'boolean'
            ? rawSocial.boardPosts
            : DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES.boardPosts,
        ownPostReplies:
          typeof rawSocial.ownPostReplies === 'boolean'
            ? rawSocial.ownPostReplies
            : DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES.ownPostReplies,
        announcements:
          typeof rawSocial.announcements === 'boolean'
            ? rawSocial.announcements
            : DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES.announcements,
        tradeDiscussions:
          typeof rawSocial.tradeDiscussions === 'boolean'
            ? rawSocial.tradeDiscussions
            : DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES.tradeDiscussions,
        mentions:
          typeof rawSocial.mentions === 'boolean'
            ? rawSocial.mentions
            : DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES.mentions,
        systemActivityInApp:
          typeof rawSocial.systemActivityInApp === 'boolean'
            ? rawSocial.systemActivityInApp
            : DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES.systemActivityInApp,
      }
    : undefined;

  return {
    tradePush: typeof settings.tradePush === 'boolean' ? settings.tradePush : true,
    waiverPush: typeof settings.waiverPush === 'boolean' ? settings.waiverPush : true,
    draftReminder: typeof settings.draftReminder === 'boolean' ? settings.draftReminder : true,
    scoringAlerts: typeof settings.scoringAlerts === 'boolean' ? settings.scoringAlerts : true,
    lineupReminder: settings.lineupReminder !== false,
    emailNotifications: settings.emailNotifications !== false,
    ...(social ? { social } : {}),
  };
}
