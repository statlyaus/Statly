import type { Prisma } from '@prisma/client';

import type {
  SocialAuthor,
  SocialBoardCategory,
  SocialDiscussionContext,
  SocialMessage,
  SocialPost,
  SocialReply,
} from '@/types/social';

import { TEAM_SYMBOL_FRAMING_SELECT, teamSymbolFramingOf } from '@/lib/teamSymbol';

import { socialDiscussionContextSchema } from './socialValidation';

export const socialAuthorMemberSelect = {
  id: true,
  userId: true,
  teamName: true,
  teamLogoUrl: true,
  ...TEAM_SYMBOL_FRAMING_SELECT,
  isActive: true,
  user: {
    select: {
      displayName: true,
    },
  },
} satisfies Prisma.LeagueMemberSelect;

export const socialMessageInclude = {
  authorMember: { select: socialAuthorMemberSelect },
} satisfies Prisma.SocialMessageInclude;

export const socialPostInclude = {
  category: true,
  authorMember: { select: socialAuthorMemberSelect },
} satisfies Prisma.SocialPostInclude;

export const socialReplyInclude = {
  authorMember: { select: socialAuthorMemberSelect },
} satisfies Prisma.SocialReplyInclude;

type AuthorMember = Prisma.LeagueMemberGetPayload<{
  select: typeof socialAuthorMemberSelect;
}>;

type MessageRecord = Prisma.SocialMessageGetPayload<{
  include: typeof socialMessageInclude;
}>;

type PostRecord = Prisma.SocialPostGetPayload<{
  include: typeof socialPostInclude;
}>;

type ReplyRecord = Prisma.SocialReplyGetPayload<{
  include: typeof socialReplyInclude;
}>;

export function toSocialAuthor(
  member: AuthorMember | null,
  userId?: string | null
): SocialAuthor | null {
  if (!member && !userId) return null;
  const avatarFraming = member ? teamSymbolFramingOf(member) : undefined;

  return {
    userId: member?.userId ?? userId ?? '',
    ...(member?.id ? { memberId: member.id, teamId: member.id } : {}),
    // A coach who has left the league keeps their messages, under a neutral name.
    displayName: (member?.isActive && member.user.displayName) || 'Former member',
    teamName: member?.teamName || 'Former team',
    ...(member?.teamLogoUrl ? { avatarUrl: member.teamLogoUrl } : {}),
    ...(avatarFraming ? { avatarFraming } : {}),
  };
}

/**
 * The other coach of a DM. One who has left the league, or whose member row is gone, is a former
 * member under the same neutral name their messages show, and the DM is read-only.
 */
export function toConversationCoach(
  member: AuthorMember | null | undefined,
  userId?: string | null
): { otherCoach: SocialAuthor; isFormerMember: boolean } {
  return {
    otherCoach: toSocialAuthor(member ?? null, userId) ?? {
      userId: '',
      displayName: 'Former member',
      teamName: 'Former team',
    },
    isFormerMember: !member?.isActive,
  };
}

export function toSocialCategory(
  category: Pick<Prisma.SocialBoardCategoryGetPayload<object>, 'id' | 'slug' | 'name' | 'sortOrder'>
): SocialBoardCategory {
  return {
    id: category.id,
    key: category.slug,
    name: category.name,
    position: category.sortOrder,
  };
}

export function toSocialMessage(record: MessageRecord, currentUserId: string): SocialMessage {
  const isRemoved = record.deletedAt !== null || record.moderationStatus === 'REMOVED';
  const context = isRemoved ? null : parseSocialDiscussionContext(record.contextJson);
  return {
    id: record.id,
    leagueId: record.leagueId,
    seasonId: record.seasonId,
    type: record.type === 'SYSTEM' ? 'system' : 'member',
    content: isRemoved ? 'Message removed' : record.content,
    ...(context ? { context } : {}),
    ...(!isRemoved && record.giphyId
      ? { gif: { provider: 'giphy' as const, id: record.giphyId } }
      : {}),
    author: toSocialAuthor(record.authorMember, record.authorUserId),
    ...(record.relatedEntityId ? { relatedEntityId: record.relatedEntityId } : {}),
    createdAt: record.createdAt.toISOString(),
    ...(record.editedAt ? { editedAt: record.editedAt.toISOString() } : {}),
    ...(record.deletedAt ? { deletedAt: record.deletedAt.toISOString() } : {}),
    moderationStatus: isRemoved ? 'removed' : 'active',
    isOwn: record.authorUserId === currentUserId,
  };
}

export function toSocialPost(record: PostRecord, currentUserId: string): SocialPost {
  const isRemoved = record.deletedAt !== null || record.moderationStatus === 'REMOVED';
  return {
    id: record.id,
    leagueId: record.leagueId,
    seasonId: record.seasonId,
    category: toSocialCategory(record.category),
    author: toSocialAuthor(record.authorMember, record.authorUserId),
    title: isRemoved ? 'Post removed' : record.title,
    body: isRemoved ? 'Post removed' : record.body,
    isPinned: record.isPinned,
    isLocked: record.isLocked,
    isAnnouncement: record.isAnnouncement,
    replyCount: record.replyCount,
    latestActivityAt: record.latestActivityAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    ...(record.editedAt ? { editedAt: record.editedAt.toISOString() } : {}),
    ...(record.deletedAt ? { deletedAt: record.deletedAt.toISOString() } : {}),
    moderationStatus: isRemoved ? 'removed' : 'active',
    isOwn: record.authorUserId === currentUserId,
  };
}

export function toSocialReply(record: ReplyRecord, currentUserId: string): SocialReply {
  const isRemoved = record.deletedAt !== null || record.moderationStatus === 'REMOVED';
  return {
    id: record.id,
    postId: record.postId,
    leagueId: record.leagueId,
    seasonId: record.seasonId,
    author: toSocialAuthor(record.authorMember, record.authorUserId),
    body: isRemoved ? 'Reply removed' : record.body,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    ...(record.editedAt ? { editedAt: record.editedAt.toISOString() } : {}),
    ...(record.deletedAt ? { deletedAt: record.deletedAt.toISOString() } : {}),
    moderationStatus: isRemoved ? 'removed' : 'active',
    isOwn: record.authorUserId === currentUserId,
  };
}

function parseSocialDiscussionContext(value: unknown): SocialDiscussionContext | null {
  if (!value) return null;
  const parsed = socialDiscussionContextSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
