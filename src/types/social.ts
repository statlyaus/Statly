export type SocialMessageType = 'member' | 'system';
export type SocialChannel = 'chat' | 'board' | 'activity';
export type SocialModerationStatus = 'active' | 'removed';
export type SocialReportReason =
  'harassment' | 'hate' | 'spam' | 'threats' | 'unsafe-link' | 'other';

export type SocialAuthor = {
  userId: string;
  memberId?: string;
  teamId?: string;
  displayName: string;
  teamName: string;
  avatarUrl?: string;
};

export type SocialDiscussionContext = {
  type: 'player' | 'trade' | 'activity';
  id: string;
  title: string;
  subtitle?: string;
  metadata?: Record<string, string>;
};

export type SocialGif = {
  provider: 'giphy';
  id: string;
};

export type SocialMessage = {
  id: string;
  leagueId: string;
  seasonId: string;
  type: SocialMessageType;
  content: string;
  context?: SocialDiscussionContext;
  gif?: SocialGif;
  author: SocialAuthor | null;
  relatedEntityId?: string;
  createdAt: string;
  editedAt?: string;
  deletedAt?: string;
  moderationStatus: SocialModerationStatus;
  isOwn: boolean;
};

export type SocialBoardCategory = {
  id: string;
  key: string;
  name: string;
  position: number;
};

export type SocialPost = {
  id: string;
  leagueId: string;
  seasonId: string;
  category: SocialBoardCategory;
  author: SocialAuthor | null;
  title: string;
  body: string;
  isPinned: boolean;
  isLocked: boolean;
  isAnnouncement: boolean;
  replyCount: number;
  latestActivityAt: string;
  createdAt: string;
  updatedAt: string;
  editedAt?: string;
  deletedAt?: string;
  moderationStatus: SocialModerationStatus;
  isOwn: boolean;
};

export type SocialReply = {
  id: string;
  postId: string;
  leagueId: string;
  seasonId: string;
  author: SocialAuthor | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  editedAt?: string;
  deletedAt?: string;
  moderationStatus: SocialModerationStatus;
  isOwn: boolean;
};

export interface SocialCursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface LeagueSocialSummary {
  leagueId: string;
  seasonId: string;
  canManage: boolean;
  canPublish: boolean;
  standardsAccepted: boolean;
  mutedUntil: string | null;
  /** The season's league chat conversation; null until its first message creates it. */
  leagueConversationId: string | null;
  unread: {
    /** League chat only. */
    chat: number;
    /** Unmuted DMs and groups the member is in; the chat badge shows this plus `chat`. */
    conversations: number;
    board: number;
    activity: number;
  };
  latestSequence: {
    chat: number;
    board: number;
    activity: number;
  };
  preferences: SocialNotificationPreferences;
  categories: SocialBoardCategory[];
}

export interface SocialPostThread {
  post: SocialPost;
  replies: SocialCursorPage<SocialReply>;
}

export type SocialNotificationPreferences = {
  chatInApp: boolean;
  boardPosts: boolean;
  ownPostReplies: boolean;
  announcements: boolean;
  tradeDiscussions: boolean;
  mentions: boolean;
  systemActivityInApp: boolean;
};

export const DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES: SocialNotificationPreferences = {
  chatInApp: true,
  boardPosts: false,
  ownPostReplies: true,
  announcements: true,
  tradeDiscussions: false,
  mentions: true,
  systemActivityInApp: true,
};

export interface CreateSocialMessageInput {
  content: string;
  context?: SocialDiscussionContext;
  gif?: SocialGif;
  idempotencyKey: string;
}

export interface CreateSocialPostInput {
  categoryId: string;
  title: string;
  body: string;
  isAnnouncement?: boolean;
  idempotencyKey: string;
}

export interface CreateSocialReplyInput {
  body: string;
  idempotencyKey: string;
}

export interface SocialRealtimeEnvelope {
  id: string;
  sequence: number;
  leagueId: string;
  seasonId: string;
  channel: SocialChannel;
  /** The chat conversation; a DM's or group's event reaches only its members. Null is league-wide. */
  conversationId?: string | null;
  event:
    | 'social:message'
    | 'social:activity'
    | 'social:post'
    | 'social:reply'
    | 'social:moderation'
    | 'social:read-state'
    // League trade threads share the members' realtime room; see server/leagues/trades/tradePublisher.
    | 'trade:update';
  payload: SocialMessage | SocialPost | SocialReply | Record<string, unknown>;
  occurredAt: string;
}
