import { prisma } from '@/lib/prisma';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';

import { SocialError } from './socialErrors';

const DEFAULT_BOARD_CATEGORIES = [
  {
    slug: 'announcements',
    name: 'Announcements',
    description: 'Official league updates from commissioners.',
    sortOrder: 0,
  },
  {
    slug: 'general',
    name: 'General discussion',
    description: 'League-wide conversation and coordination.',
    sortOrder: 1,
  },
  {
    slug: 'trades',
    name: 'Trades',
    description: 'Trade ideas, negotiations, and discussion.',
    sortOrder: 2,
  },
  {
    slug: 'rules',
    name: 'Rules and league decisions',
    description: 'League rules, proposals, and recorded decisions.',
    sortOrder: 3,
  },
] as const;

export const DEFAULT_BOARD_CATEGORY_SLUGS = DEFAULT_BOARD_CATEGORIES.map(({ slug }) => slug);

export interface LeagueSocialAccess {
  leagueId: string;
  seasonId: string;
  userId: string;
  memberId: string;
  canManage: boolean;
  mutedUntil: Date | null;
  standardsAccepted: boolean;
  canPublish: boolean;
}

export async function requireLeagueSocialAccess(
  leagueId: string,
  userId: string
): Promise<LeagueSocialAccess> {
  // Every chat and notification refresh passes here, so reads that can share a wait do.
  const [membership, knownSeasonId] = await Promise.all([
    getLeagueMembershipAccess(leagueId, userId),
    readActiveSeasonId(leagueId),
  ]);
  if (!membership.isMember) {
    throw new SocialError('FORBIDDEN', 'You are not an active member of this league');
  }
  if (!membership.memberId) {
    throw new SocialError(
      'CONFLICT',
      'Your league membership must finish syncing before social features are available'
    );
  }

  const [{ seasonId, mute }, member] = await Promise.all([
    loadSeasonAndMute(leagueId, userId, knownSeasonId),
    prisma.leagueMember.findFirst({
      where: { id: membership.memberId, leagueId, userId, isActive: true },
      select: { socialStandardsAcceptedAt: true },
    }),
  ]);
  if (!member) {
    throw new SocialError('FORBIDDEN', 'Active league membership is required');
  }

  return {
    leagueId,
    seasonId,
    userId,
    memberId: membership.memberId,
    canManage: membership.canManage,
    mutedUntil: mute?.expiresAt ?? null,
    standardsAccepted: Boolean(member.socialStandardsAcceptedAt),
    canPublish: !mute && Boolean(member.socialStandardsAcceptedAt),
  };
}

async function loadSeasonAndMute(leagueId: string, userId: string, knownSeasonId: string | null) {
  const findMute = (seasonId: string) => {
    const now = new Date();
    return prisma.socialMute.findFirst({
      where: {
        leagueId,
        seasonId,
        mutedUserId: userId,
        revokedAt: null,
        startsAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: 'desc' },
      select: { expiresAt: true },
    });
  };
  const [seasonId, knownMute] = await Promise.all([
    ensureKnownSeason(leagueId, knownSeasonId),
    knownSeasonId ? findMute(knownSeasonId) : null,
  ]);
  return { seasonId, mute: seasonId === knownSeasonId ? knownMute : await findMute(seasonId) };
}

export function requireSocialPublishingAccess(access: LeagueSocialAccess): void {
  if (!access.canPublish) {
    if (!access.standardsAccepted) {
      throw new SocialError(
        'FORBIDDEN',
        'Accept the Statly community standards before publishing league social content'
      );
    }
    throw new SocialError(
      'MUTED',
      access.mutedUntil
        ? `You cannot publish league social content until ${access.mutedUntil.toISOString()}`
        : 'You cannot publish league social content'
    );
  }
}

export function requireSocialManager(access: LeagueSocialAccess): void {
  if (!access.canManage) {
    throw new SocialError('FORBIDDEN', 'Commissioner permission is required');
  }
}

export async function ensureActiveLeagueSeason(leagueId: string): Promise<string> {
  return ensureKnownSeason(leagueId, await readActiveSeasonId(leagueId));
}

async function readActiveSeasonId(leagueId: string): Promise<string | null> {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    select: { activeSeasonId: true },
  });
  return league?.activeSeasonId ?? null;
}

async function ensureKnownSeason(leagueId: string, knownSeasonId: string | null): Promise<string> {
  // Nearly every request finds the season and its default categories in place: answer from reads,
  // and open the seeding (write) transaction only when something is missing.
  if (knownSeasonId) {
    const [season, defaults] = await Promise.all([
      prisma.leagueSeason.findFirst({
        where: { id: knownSeasonId, leagueId },
        select: { id: true },
      }),
      prisma.socialBoardCategory.count({
        where: {
          seasonId: knownSeasonId,
          slug: { in: DEFAULT_BOARD_CATEGORY_SLUGS },
        },
      }),
    ]);
    if (season && defaults === DEFAULT_BOARD_CATEGORIES.length) return season.id;
  }

  return prisma.$transaction(async (tx) => {
    const ensureDefaultCategories = async (seasonId: string): Promise<void> => {
      for (const category of DEFAULT_BOARD_CATEGORIES) {
        await tx.socialBoardCategory.upsert({
          where: {
            seasonId_slug: {
              seasonId,
              slug: category.slug,
            },
          },
          update: {
            name: category.name,
            description: category.description,
            sortOrder: category.sortOrder,
          },
          create: {
            leagueId,
            seasonId,
            ...category,
          },
        });
      }
    };

    const league = await tx.league.findUnique({
      where: { id: leagueId },
      select: {
        id: true,
        activeSeasonId: true,
        settings: { select: { startAt: true } },
      },
    });
    if (!league) {
      throw new SocialError('NOT_FOUND', 'League not found');
    }

    if (league.activeSeasonId) {
      const activeSeason = await tx.leagueSeason.findFirst({
        where: { id: league.activeSeasonId, leagueId },
        select: { id: true },
      });
      if (activeSeason) {
        await ensureDefaultCategories(activeSeason.id);
        return activeSeason.id;
      }
    }

    // Concurrent first requests both reach here; ON CONFLICT DO NOTHING lets the loser read the
    // winner's row instead of failing on the unique key, as upsert did (#1009).
    const year = (league.settings.startAt ?? new Date()).getUTCFullYear();
    await tx.leagueSeason.createMany({
      data: { leagueId, year, label: String(year), startsAt: league.settings.startAt },
      skipDuplicates: true,
    });
    const season = await tx.leagueSeason.findUniqueOrThrow({
      where: { leagueId_year: { leagueId, year } },
      select: { id: true },
    });

    await tx.league.update({
      where: { id: leagueId },
      data: { activeSeasonId: season.id },
    });

    await ensureDefaultCategories(season.id);

    return season.id;
  });
}
