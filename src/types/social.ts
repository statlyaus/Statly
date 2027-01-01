import type { TeamSymbolFraming } from '@/lib/teamSymbol';

/** The longest chat or direct message the server takes, in characters. */
export const SOCIAL_MESSAGE_MAX_LENGTH = 1_000;

export type SocialMessageType = 'member' | 'system';
export type SocialChannel = 'chat' | 'board' | 'activity';
export type SocialModerationStatus = 'active' | 'removed';
export type SocialReportReason =
  'harassment' | 'hate' | 'spam' | 'threats' | 'unsafe-link' | 'other';

/** What a commissioner can take down. */
export type SocialContentType = 'message' | 'post' | 'reply';

/** What a coach can report: content, or another coach (`member`: their name, symbol or behaviour). */
export type SocialReportContentType = SocialContentType | 'member';

export type SocialAuthor = {
  userId: string;
  memberId?: string;
  teamId?: string;
  displayName: string;
  teamName: string;
  avatarUrl?: string;
  /** How the team symbol in `avatarUrl` is framed, when its owner moved or zoomed it. */
  avatarFraming?: TeamSymbolFraming;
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

/** A league member named in a league chat message, under their team's current name. */
export type SocialMention = {
  memberId: string;
  teamName: string;
};

/** What a coach can react to a chat message with, in the order shown. */
export const SOCIAL_REACTIONS = ['👍', '❤️', '😂', '😮', '👏', '🔥'] as const;
export type SocialReactionEmoji = (typeof SOCIAL_REACTIONS)[number];

/** One emoji on a message and the coaches who used it, first to last. */
export type SocialReaction = {
  emoji: SocialReactionEmoji;
  coaches: SocialMention[];
};

/** One coach adding or taking back one reaction. */
export type SocialReactionChange = {
  messageId: string;
  emoji: SocialReactionEmoji;
  reacted: boolean;
  coach: SocialMention;
  /** Who reacted. Live delivery leaves out anyone who has blocked them. */
  author: { userId: string };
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
  /**
   * The active members a league chat message mentions (`<@memberId>` in `content`). Empty for DMs,
   * groups, activity and removed messages; absent on a send replayed from before mentions existed.
   */
  mentions?: SocialMention[];
  /**
   * Only on a page of messages, without coaches the reader has blocked. Absent everywhere else, which
   * means unchanged, not none.
   */
  reactions?: SocialReaction[];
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
  /** The signed-in coach's league member id. */
  memberId: string;
  /** Active members the coach can mention in league chat (themselves left out), by team name. */
  mentionableMembers: SocialMention[];
}

/** What every row of the conversation list carries, league chat and DMs alike. */
interface SocialConversationSummaryBase {
  /** The newest coach message; a removed one shows as removed, never its text. */
  lastMessage: SocialMessage | null;
  /** New messages from others after this coach's own read position. */
  unread: number;
  /**
   * The conversation's newest outbox sequence (messages, edits, removals; read receipts excluded),
   * 0 when it has none. A poll compares it to the last one it saw to know whether to reload.
   */
  latestSequence: number;
  /** When that newest event happened; null when there is none. */
  latestActivityAt: string | null;
}

export type SocialConversationSummary =
  | (SocialConversationSummaryBase & {
      kind: 'league';
      /** Null until the season's first league message creates the conversation. */
      id: string | null;
    })
  | (SocialConversationSummaryBase & {
      kind: 'dm';
      id: string;
      /** The other coach; a coach who has left the league shows as "Former member". */
      otherCoach: SocialAuthor;
      /** The other coach has left the league: the DM is read-only. */
      isFormerMember: boolean;
    });

export interface SocialConversationList {
  leagueId: string;
  seasonId: string;
  /** League chat first, then the coach's DMs (hidden ones left out), newest activity first. */
  conversations: SocialConversationSummary[];
  /** The highest `latestSequence` in the list: one number for a poll to compare. */
  latestSequence: number;
}

// Types, not interfaces: a message result is stored as the idempotent command's JSON response.
export type SocialConversationMessageResult = {
  conversationId: string;
  message: SocialMessage;
};

export type SocialConversationReadResult = {
  conversationId: string;
  sequence: number;
};

/** A block as it was just made; its id lifts it again. */
export type SocialBlockResult = {
  id: string;
};

/** A coach this account has blocked, in every league at once. */
export interface BlockedCoach {
  id: string;
  displayName: string;
  /** Their teams in leagues this account is also in; empty when no league is shared any more. */
  teamNames: string[];
  blockedAt: string;
}

/** Null when the coaches have no DM yet: opening never creates one. */
export type SocialConversationOpenResult = {
  conversationId: string | null;
};

export type SocialConversationHideResult = {
  conversationId: string;
  hidden: true;
};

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

/**
 * What a league notice is about. Each stored kind has its own switch: trades and waivers in the
 * team's alerts, the rest in chat settings.
 */
export type LeagueNotificationKind =
  | 'ANNOUNCEMENT'
  | 'TRADE_TALK'
  | 'BOARD_POST'
  | 'REPLY'
  | 'MENTION'
  /** A step in one of the coach's own trades. */
  | 'TRADE'
  /** How one of the coach's own waiver claims ended. */
  | 'WAIVER'
  /** Reports waiting for a commissioner. Counted when the bell loads, never a stored notice. */
  | 'REPORT';

export interface LeagueNotificationItem {
  id: string;
  kind: LeagueNotificationKind;
  /**
   * The post's title (for a reply, the title of the post replied to; for a mention, the start of
   * the message; for a trade or a waiver claim, what happened).
   */
  title: string;
  /**
   * The team that posted, replied or mentioned, or null once that member is gone. Null for a trade
   * or a waiver claim.
   */
  actorTeamName: string | null;
  /** The view the notice opens. */
  href: string;
  createdAt: string;
  read: boolean;
}

export interface LeagueNotificationList {
  /** Unread notices plus `toReview`. */
  unread: number;
  /** Reported items waiting for this commissioner; they clear when handled, not when read. */
  toReview: number;
  items: LeagueNotificationItem[];
}

/** Where reported content was posted; `coach` when the report is about a coach, not something posted. */
export type SocialReportPlace =
  'league-chat' | 'direct-message' | 'group' | 'post' | 'reply' | 'coach';

/** What has happened to reported content since the last report on it. */
export type SocialReportState = 'unchanged' | 'edited' | 'deleted-by-author' | 'removed';

/** Reported text as a coach saw it when they reported it. */
export interface SocialReportedCopy {
  title?: string;
  text: string;
  gif?: SocialGif;
}

/**
 * Every open report on one message, post, reply or coach. It never names the conversation a message came
 * from, or carries anything else from it.
 */
export interface SocialReportCase {
  contentType: SocialReportContentType;
  contentId: string;
  place: SocialReportPlace;
  /** The author's team, or "Former member". */
  authorName: string;
  state: SocialReportState;
  /** Oldest first, one per different text; empty when no copy was kept and the content is gone. */
  copies: SocialReportedCopy[];
  reports: Array<{
    id: string;
    reason: SocialReportReason;
    details: string | null;
    /** The reporter's team or "Former member"; null when reporters are not shown. */
    reporterName: string | null;
    reportedAt: string;
  }>;
}

export interface SocialReportCaseList {
  /** Longest waiting first. */
  cases: SocialReportCase[];
}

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
    /** One reaction added or taken back (`SocialReactionChange`). Never unread. */
    | 'social:reaction'
    | 'social:read-state'
    /** Sent to the ended season's room: the league has moved to `payload.seasonId`. */
    | 'social:season-started'
    // League trade threads share the members' realtime room; see server/leagues/trades/tradePublisher.
    | 'trade:update';
  payload: SocialMessage | SocialPost | SocialReply | Record<string, unknown>;
  occurredAt: string;
}
