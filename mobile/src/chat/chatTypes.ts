/** What chat, the board, reports and blocks answer. Most are the site's own wire types. */
import type {
  BlockedCoach,
  LeagueSocialSummary,
  SocialConversationList,
  SocialConversationMessageResult,
  SocialConversationOpenResult,
  SocialCursorPage,
  SocialMessage,
  SocialPost,
  SocialPostThread,
  SocialReply,
} from '@/types/social';

/** GET /api/leagues/[id]/social/summary */
export type ChatSummary = Pick<
  LeagueSocialSummary,
  | 'seasonId'
  | 'canManage'
  | 'canPublish'
  | 'standardsAccepted'
  | 'mutedUntil'
  | 'leagueConversationId'
  | 'unread'
  | 'categories'
  | 'memberId'
  | 'mentionableMembers'
>;

/** GET /api/leagues/[id]/social/conversations */
export type ChatConversationList = Pick<SocialConversationList, 'conversations'>;

/**
 * GET /api/leagues/[id]/social/messages and
 * GET /api/leagues/[id]/social/conversations/[conversationId]/messages
 */
export type ChatMessagePage = SocialCursorPage<SocialMessage>;

/** POST /api/leagues/[id]/social/messages (league chat) */
export type LeagueMessageAnswer = SocialMessage;

/**
 * POST /api/leagues/[id]/social/conversations/direct and
 * POST /api/leagues/[id]/social/conversations/[conversationId]/messages
 */
export type ConversationMessageAnswer = SocialConversationMessageResult;

/** POST /api/leagues/[id]/social/conversations/direct/open */
export type OpenDirectAnswer = SocialConversationOpenResult;

/** GET /api/leagues/[id]/social/posts */
export type ChatPostPage = SocialCursorPage<SocialPost>;

/** GET /api/leagues/[id]/social/posts/[postId] */
export type ChatPostThread = SocialPostThread;

/** POST /api/leagues/[id]/social/posts and PATCH, DELETE …/posts/[postId] */
export type PostAnswer = SocialPost;

/** POST /api/leagues/[id]/social/posts/[postId]/replies and PATCH, DELETE …/replies/[replyId] */
export type ReplyAnswer = SocialReply;

/** GET /api/account/blocks */
export interface BlockedCoachList {
  blocks: BlockedCoach[];
}
