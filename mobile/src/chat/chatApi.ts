import type { SocialReportContentType, SocialReportReason } from '@/types/social';

import { api } from '~/api/client';

import type {
  BlockedCoachList,
  ChatConversationList,
  ChatMessagePage,
  ChatPostPage,
  ChatPostThread,
  ChatSummary,
  ConversationMessageAnswer,
  LeagueMessageAnswer,
  OpenDirectAnswer,
  PostAnswer,
  ReplyAnswer,
} from './chatTypes';

/** League chat's place in the app's paths. The server gives it an id only once someone writes. */
export const LEAGUE_CHAT = 'league';

export const chatKeys = {
  all: (leagueId: string) => ['chat', leagueId] as const,
  summary: (leagueId: string) => ['chat', leagueId, 'summary'] as const,
  conversations: (leagueId: string) => ['chat', leagueId, 'conversations'] as const,
  direct: (leagueId: string, memberId: string) => ['chat', leagueId, 'direct', memberId] as const,
  messages: (leagueId: string, conversationId: string) =>
    ['chat', leagueId, 'messages', conversationId] as const,
  posts: (leagueId: string) => ['chat', leagueId, 'posts'] as const,
  thread: (leagueId: string, postId: string) => ['chat', leagueId, 'thread', postId] as const,
};
export const blocksQueryKey = ['blocks'] as const;

const id = encodeURIComponent;
const social = (leagueId: string) => `/api/leagues/${id(leagueId)}/social`;
const query = (cursor: string | null) => (cursor ? `?cursor=${id(cursor)}` : '');

export const getSummary = (leagueId: string, signal?: AbortSignal) =>
  api<ChatSummary>(`${social(leagueId)}/summary`, { signal });

export const getConversations = (leagueId: string, signal?: AbortSignal) =>
  api<ChatConversationList>(`${social(leagueId)}/conversations`, { signal });

const conversationPath = (leagueId: string, conversationId: string) =>
  conversationId === LEAGUE_CHAT
    ? `${social(leagueId)}/messages`
    : `${social(leagueId)}/conversations/${id(conversationId)}/messages`;

/** Newest page first. Each page runs oldest to newest. */
export const getMessages = (
  leagueId: string,
  conversationId: string,
  cursor: string | null,
  signal?: AbortSignal
) =>
  api<ChatMessagePage>(`${conversationPath(leagueId, conversationId)}${query(cursor)}`, { signal });

/** The key makes a second go at the same message save it once. */
export async function sendMessage(
  leagueId: string,
  conversationId: string,
  content: string,
  idempotencyKey: string
) {
  const answer = await api<LeagueMessageAnswer | ConversationMessageAnswer>(
    conversationPath(leagueId, conversationId),
    { method: 'POST', body: { content, idempotencyKey } }
  );
  return 'message' in answer ? answer.message : answer;
}

/** A coach's first message to another opens their conversation. */
export const sendDirectMessage = (
  leagueId: string,
  memberId: string,
  content: string,
  idempotencyKey: string
) =>
  api<ConversationMessageAnswer>(`${social(leagueId)}/conversations/direct`, {
    method: 'POST',
    body: { memberId, content, idempotencyKey },
  });

/** Null when the two coaches have not written to each other yet. */
export const openDirect = (leagueId: string, memberId: string) =>
  api<OpenDirectAnswer>(`${social(leagueId)}/conversations/direct/open`, {
    method: 'POST',
    body: { memberId },
  });

export const hideConversation = (leagueId: string, conversationId: string) =>
  api(`${social(leagueId)}/conversations/${id(conversationId)}/hide`, { method: 'POST', body: {} });

export const markConversationRead = (leagueId: string, conversationId: string) =>
  conversationId === LEAGUE_CHAT
    ? markChannelRead(leagueId, 'chat')
    : api(`${social(leagueId)}/conversations/${id(conversationId)}/read`, {
        method: 'POST',
        body: {},
      });

export const markChannelRead = (leagueId: string, channel: 'chat' | 'board') =>
  api(`${social(leagueId)}/read-state`, { method: 'PATCH', body: { channel } });

export const editMessage = (leagueId: string, messageId: string, content: string) =>
  api(`${social(leagueId)}/messages/${id(messageId)}`, { method: 'PATCH', body: { content } });

export const getPosts = (leagueId: string, cursor: string | null, signal?: AbortSignal) =>
  api<ChatPostPage>(`${social(leagueId)}/posts${query(cursor)}`, { signal });

/** The post with its newest replies; a cursor reads the replies before them. */
export const getThread = (
  leagueId: string,
  postId: string,
  cursor: string | null,
  signal?: AbortSignal
) => api<ChatPostThread>(`${social(leagueId)}/posts/${id(postId)}${query(cursor)}`, { signal });

export interface NewPost {
  categoryId: string;
  title: string;
  body: string;
  isAnnouncement: boolean;
  idempotencyKey: string;
}

export const createPost = (leagueId: string, post: NewPost) =>
  api<PostAnswer>(`${social(leagueId)}/posts`, { method: 'POST', body: post });

export const editPost = (leagueId: string, postId: string, post: { title: string; body: string }) =>
  api<PostAnswer>(`${social(leagueId)}/posts/${id(postId)}`, { method: 'PATCH', body: post });

export const sendReply = (leagueId: string, postId: string, body: string, idempotencyKey: string) =>
  api<ReplyAnswer>(`${social(leagueId)}/posts/${id(postId)}/replies`, {
    method: 'POST',
    body: { body, idempotencyKey },
  });

export const editReply = (leagueId: string, replyId: string, body: string) =>
  api<ReplyAnswer>(`${social(leagueId)}/replies/${id(replyId)}`, {
    method: 'PATCH',
    body: { body },
  });

const COLLECTION = { message: 'messages', post: 'posts', reply: 'replies' } as const;

/** Takes down the coach's own message, post or reply. */
export const deleteContent = (
  leagueId: string,
  contentType: keyof typeof COLLECTION,
  contentId: string
) => api(`${social(leagueId)}/${COLLECTION[contentType]}/${id(contentId)}`, { method: 'DELETE' });

export const acceptStandards = (leagueId: string) =>
  api(`${social(leagueId)}/standards`, { method: 'POST', body: {} });

export interface ReportInput {
  contentType: SocialReportContentType;
  contentId: string;
  reason: SocialReportReason;
  details?: string;
}

export const reportContent = (leagueId: string, report: ReportInput) =>
  api(`${social(leagueId)}/reports`, { method: 'POST', body: report });

export const blockCoach = (leagueId: string, memberId: string) =>
  api(`${social(leagueId)}/blocks`, { method: 'POST', body: { memberId } });

export const getBlocks = (signal?: AbortSignal) =>
  api<BlockedCoachList>('/api/account/blocks', { signal });

export const unblockCoach = (blockId: string) =>
  api(`/api/account/blocks/${id(blockId)}`, { method: 'DELETE' });
