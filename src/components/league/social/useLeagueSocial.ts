'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useSocket } from '@/contexts/SocketContext';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { applyReaction, keepReactions } from '@/lib/socialReactions';
import type {
  CreateSocialMessageInput,
  CreateSocialPostInput,
  CreateSocialReplyInput,
  LeagueSocialSummary,
  SocialAuthor,
  SocialChannel,
  SocialCursorPage,
  SocialMessage,
  SocialNotificationPreferences,
  SocialPost,
  SocialPostThread,
  SocialReactionChange,
  SocialReactionEmoji,
  SocialRealtimeEnvelope,
  SocialReportContentType,
  SocialReportReason,
  SocialReply,
} from '@/types/social';

import {
  followLeagueSocialSeason,
  leagueSocialRoomSeason,
  subscribeLeagueSocialRoom,
  type LeagueSocialRoomStatus,
} from './leagueSocialRoom';
import { readApiData, sortMessages } from './socialApiData';

type ThreadState = SocialCursorPage<SocialReply> & {
  loading: boolean;
  error: string | null;
};

export type SocialPostSort = 'latestActivity' | 'createdAt';

// Catch-up cadence while no live room is delivering events (no socket, a disconnected socket, or a
// join the server never answers). One summary request per tick; the snapshot reloads only when a
// channel's latest sequence advanced.
const SOCIAL_CATCH_UP_INTERVAL_MS = 10_000;

/** How many pages of league chat one resync reads back through before it drops anything older. */
const MAX_CHAT_RESYNC_PAGES = 4;

// An unanswered join means the socket is not delivering; only a refusal is an authorization failure.

interface LeagueSocialState {
  summary: LeagueSocialSummary | null;
  messages: SocialMessage[];
  activity: SocialMessage[];
  posts: SocialPost[];
  threads: Record<string, ThreadState>;
  messagesCursor: string | null;
  activityCursor: string | null;
  postsCursor: string | null;
  loading: boolean;
  loadingEarlierMessages: boolean;
  loadingEarlierActivity: boolean;
  loadingMorePosts: boolean;
  sendingMessage: boolean;
  creatingPost: boolean;
  error: string | null;
  /** Why the last "Load earlier" or "Load more" failed, one for each list that has the button. */
  earlierMessagesError: string | null;
  earlierActivityError: string | null;
  morePostsError: string | null;
  submitError: string | null;
}

const initialState: LeagueSocialState = {
  summary: null,
  messages: [],
  activity: [],
  posts: [],
  threads: {},
  messagesCursor: null,
  activityCursor: null,
  postsCursor: null,
  loading: true,
  loadingEarlierMessages: false,
  loadingEarlierActivity: false,
  loadingMorePosts: false,
  sendingMessage: false,
  creatingPost: false,
  error: null,
  earlierMessagesError: null,
  earlierActivityError: null,
  morePostsError: null,
  submitError: null,
};

function createIdempotencyKey(prefix: string): string {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}:${id}`;
}

function memberMessagesOnly(messages: SocialMessage[]): SocialMessage[] {
  return messages.filter((message) => message.type !== 'system');
}

function activityMessagesOnly(messages: SocialMessage[]): SocialMessage[] {
  return messages.filter((message) => message.type === 'system');
}

function sortPosts(posts: SocialPost[]): SocialPost[] {
  return [...posts].sort((left, right) => {
    if (left.isPinned !== right.isPinned) return left.isPinned ? -1 : 1;
    return new Date(right.latestActivityAt).getTime() - new Date(left.latestActivityAt).getTime();
  });
}

function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  return [...items.filter((candidate) => candidate.id !== item.id), item];
}

function upsertMessage(messages: SocialMessage[], message: SocialMessage): SocialMessage[] {
  const current = messages.find((candidate) => candidate.id === message.id);
  return sortMessages(upsertById(messages, keepReactions(message, current)));
}

/**
 * Merges a snapshot into what is on screen. `before` is what was on screen when the snapshot was
 * requested: an item changed since then (a realtime event, the coach's own action) is newer than the
 * snapshot and stays. Every other item takes the snapshot's version, so an edit or removal made while
 * the live connection was down shows even when a new message arrives during the reload.
 */
function reconcileById<T extends { id: string }>(current: T[], snapshot: T[], before: T[]): T[] {
  const unchanged = new Set(before);
  const reconciled = new Map(snapshot.map((item) => [item.id, item]));
  current.forEach((item) => {
    if (!reconciled.has(item.id) || !unchanged.has(item)) reconciled.set(item.id, item);
  });
  return [...reconciled.values()];
}

/** What a chat resync read; `coversScreen` when that includes every message that was on screen. */
type ChatResync = SocialCursorPage<SocialMessage> & { coversScreen: boolean };

/**
 * Drops messages older than what a chat resync read. They may have been edited or removed since, or
 * sit behind a gap; "Load earlier" pages back to them from the resync's cursor.
 */
function dropOlderThanRead(
  current: SocialMessage[],
  { items, nextCursor }: SocialCursorPage<SocialMessage>
): SocialMessage[] {
  if (nextCursor === null || items.length === 0) return current;
  const readIds = new Set(items.map((message) => message.id));
  return current.filter(
    (message) => message.createdAt > items[0].createdAt || readIds.has(message.id)
  );
}

/**
 * Reconciles a resync page of activity with what is on screen. When the page has older messages
 * behind it and shares none with the list, more arrived while disconnected than one page holds.
 * Merging would hide that gap in the middle of the conversation, so the page replaces the list
 * (keeping anything newer that realtime already delivered) and "Load earlier" pages back from it.
 */
function reconcileMessagePage(
  current: SocialMessage[],
  snapshot: SocialMessage[],
  hasEarlier: boolean,
  before: SocialMessage[]
): SocialMessage[] {
  const snapshotIds = new Set(snapshot.map((message) => message.id));
  const disjoint =
    hasEarlier && current.length > 0 && !current.some((message) => snapshotIds.has(message.id));
  if (!disjoint) return reconcileById(current, snapshot, before);

  const newestSnapshotAt = snapshot.reduce(
    (newest, message) => (message.createdAt > newest ? message.createdAt : newest),
    ''
  );
  return [...snapshot, ...current.filter((message) => message.createdAt > newestSnapshotAt)];
}

function reconcileSummary(
  current: LeagueSocialSummary | null,
  snapshot: LeagueSocialSummary
): LeagueSocialSummary {
  if (
    !current ||
    current.leagueId !== snapshot.leagueId ||
    current.seasonId !== snapshot.seasonId
  ) {
    return snapshot;
  }

  const channels: SocialChannel[] = ['chat', 'board', 'activity'];
  return channels.reduce<LeagueSocialSummary>((result, channel) => {
    if (current.latestSequence[channel] <= snapshot.latestSequence[channel]) return result;
    return {
      ...result,
      latestSequence: {
        ...result.latestSequence,
        [channel]: current.latestSequence[channel],
      },
      unread: {
        ...result.unread,
        [channel]: current.unread[channel],
      },
    };
  }, snapshot);
}

/** `roomSeasonId` is the season the socket has joined; a late event from another one is dropped. */
function getRealtimePayload<T>(
  value: T | SocialRealtimeEnvelope,
  leagueId: string,
  roomSeasonId: string | null
): T | null {
  if (!value || typeof value !== 'object') return null;
  if ('leagueId' in value && value.leagueId !== leagueId) return null;
  if (roomSeasonId && 'seasonId' in value && value.seasonId !== roomSeasonId) return null;
  if ('payload' in value && 'event' in value) return value.payload as T;
  return value as T;
}

function getRealtimeSequence(
  value: SocialMessage | SocialPost | SocialReply | SocialRealtimeEnvelope
): number | null {
  return 'sequence' in value && Number.isInteger(value.sequence) ? value.sequence : null;
}

/**
 * What league chat does with a realtime chat event. An event that names another conversation (a DM
 * or group) is not league chat's: ignore it. While the summary has no league conversation (none
 * existed when it loaded, or it is still another season's), an event naming one is resynced instead,
 * which learns the id.
 */
function leagueChatEventAction(
  value: unknown,
  summary: LeagueSocialSummary | null
): 'apply' | 'ignore' | 'resync' {
  const event = (
    value && typeof value === 'object' ? value : {}
  ) as Partial<SocialRealtimeEnvelope>;
  const { conversationId } = event;
  if (typeof conversationId !== 'string' || conversationId === '') return 'apply';
  const leagueConversationId =
    summary?.seasonId === event.seasonId ? (summary?.leagueConversationId ?? null) : null;
  if (leagueConversationId === null) return 'resync';
  return conversationId === leagueConversationId ? 'apply' : 'ignore';
}

function updateRealtimeSummary(
  summary: LeagueSocialSummary | null,
  channel: SocialChannel,
  sequence: number | null,
  isOwn: boolean
): LeagueSocialSummary | null {
  if (!summary || sequence === null || sequence <= summary.latestSequence[channel]) {
    return summary;
  }

  return {
    ...summary,
    latestSequence: {
      ...summary.latestSequence,
      [channel]: sequence,
    },
    unread: {
      ...summary.unread,
      [channel]: isOwn ? summary.unread[channel] : summary.unread[channel] + 1,
    },
  };
}

export interface LeagueSocialController extends LeagueSocialState {
  clearSubmitError: () => void;
  retry: () => Promise<void>;
  loadEarlierMessages: () => Promise<void>;
  loadEarlierActivity: () => Promise<void>;
  loadMorePosts: () => Promise<void>;
  sendMessage: (input: CreateSocialMessageInput) => Promise<SocialMessage>;
  createPost: (input: Omit<CreateSocialPostInput, 'idempotencyKey'>) => Promise<SocialPost>;
  updatePost: (
    postId: string,
    input: { title?: string; body?: string; isPinned?: boolean; isLocked?: boolean }
  ) => Promise<SocialPost>;
  deletePost: (postId: string) => Promise<SocialPost>;
  updatePreferences: (
    preferences: SocialNotificationPreferences
  ) => Promise<SocialNotificationPreferences>;
  acceptStandards: () => Promise<void>;
  /** Edits the member's own chat message. */
  editMessage: (messageId: string, content: string) => Promise<void>;
  /** Deletes the member's own chat message; the league sees "Message removed". */
  deleteMessage: (messageId: string) => Promise<void>;
  /** Adds or takes back the coach's reaction to a chat message. */
  reactToMessage: (
    messageId: string,
    emoji: SocialReactionEmoji,
    reacted: boolean
  ) => Promise<void>;
  reportContent: (
    contentType: SocialReportContentType,
    contentId: string,
    reason: SocialReportReason,
    details?: string
  ) => Promise<void>;
  /** Blocks a coach in every league and takes what they wrote off the screen. */
  blockCoach: (memberId: string) => Promise<void>;
  moderateContent: (
    contentType: 'message' | 'post' | 'reply',
    contentId: string,
    reason: string
  ) => Promise<void>;
  loadReplies: (postId: string, loadMore?: boolean) => Promise<void>;
  createReply: (postId: string, body: string, idempotencyKey: string) => Promise<void>;
  editReply: (replyId: string, body: string) => Promise<void>;
  deleteReply: (replyId: string) => Promise<void>;
  markRead: (channel: SocialChannel) => Promise<void>;
  postSort: SocialPostSort;
  setPostSort: (sort: SocialPostSort) => void;
}

export function useLeagueSocial(leagueId: string, currentUserId?: string): LeagueSocialController {
  const socket = useSocket();
  const [state, setState] = useState<LeagueSocialState>(initialState);
  const [postSort, setPostSort] = useState<SocialPostSort>('latestActivity');
  const inFlightReadSequences = useRef<Partial<Record<SocialChannel, number>>>({});
  const resyncPromiseRef = useRef<Promise<void> | null>(null);
  const postAttemptRef = useRef<{ draft: string; idempotencyKey: string } | null>(null);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const stateRef = useRef(state);
  const socketRef = useRef(socket);
  socketRef.current = socket;
  const basePath = useMemo(() => `/api/leagues/${encodeURIComponent(leagueId)}/social`, [leagueId]);

  const apiRequest = useCallback(
    async <T>(path: string, init: RequestInit = {}): Promise<T> => {
      const response = await authenticatedFetch(`${basePath}${path}`, init, currentUserId);
      return readApiData<T>(response);
    },
    [basePath, currentUserId]
  );

  const clearSubmitError = useCallback((): void => {
    setState((current) =>
      current.submitError === null ? current : { ...current, submitError: null }
    );
  }, []);

  /** Moves the live room when a response names a season other than the one it was joined for. */
  const followSeason = useCallback(
    (seasonId: string): void => {
      if (socketRef.current) followLeagueSocialSeason(socketRef.current, leagueId, seasonId);
    },
    [leagueId]
  );

  /**
   * The newest page of league chat, then back through earlier pages, up to a limit, until every
   * message on screen has been read again: an edit or removal can be on any of them. `coversScreen`
   * says it got there, so the list and its "Load earlier" cursor can stay as they are. Otherwise the
   * screen must drop whatever is older than what was read.
   */
  const loadMessagesOnScreen = useCallback(
    async ({ messages: onScreen, messagesCursor }: LeagueSocialState): Promise<ChatResync> => {
      const loadPage = (cursor?: string) =>
        apiRequest<SocialCursorPage<SocialMessage>>(
          `/messages?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
        );
      let { items, nextCursor } = await loadPage();
      const onScreenIds = new Set(onScreen.map((message) => message.id));
      const overlaps = items.some((message) => onScreenIds.has(message.id));
      const oldestIndex = () => items.findIndex((message) => message.id === onScreen[0]?.id);
      for (
        let pages = 1;
        overlaps && nextCursor && oldestIndex() < 0 && pages < MAX_CHAT_RESYNC_PAGES;
        pages += 1
      ) {
        const earlier: SocialCursorPage<SocialMessage> = await loadPage(nextCursor);
        items = [...earlier.items, ...items];
        nextCursor = earlier.nextCursor;
      }
      // Without a cursor the screen does not know what is behind it, so take the page's.
      const coversScreen = messagesCursor !== null && oldestIndex() >= 0;
      if (coversScreen) items = items.slice(oldestIndex());
      return { items, nextCursor, coversScreen };
    },
    [apiRequest]
  );

  const loadInitial = useCallback(async (): Promise<void> => {
    const before = stateRef.current;
    setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const [summary, messagePage, activityPage, postPage] = await Promise.all([
        apiRequest<LeagueSocialSummary>('/summary'),
        loadMessagesOnScreen(before),
        apiRequest<SocialCursorPage<SocialMessage>>('/activity?limit=50'),
        apiRequest<SocialCursorPage<SocialPost>>(`/posts?limit=30&sort=${postSort}`),
      ]);
      followSeason(summary.seasonId);
      // The requests can fall either side of a season change, so each item is checked, not each list.
      const inSeason = <T extends { seasonId: string }>(items: T[]): T[] =>
        items.filter((item) => item.seasonId === summary.seasonId);
      const merge = (current: LeagueSocialState): LeagueSocialState => {
        const seasonChanged =
          current.summary !== null && current.summary.seasonId !== summary.seasonId;

        return {
          ...current,
          summary: reconcileSummary(current.summary, summary),
          threads: seasonChanged ? {} : current.threads,
          messages: sortMessages(
            reconcileById(
              messagePage.coversScreen
                ? inSeason(current.messages)
                : dropOlderThanRead(inSeason(current.messages), messagePage),
              inSeason(memberMessagesOnly(messagePage.items)),
              before.messages
            )
          ),
          activity: sortMessages(
            reconcileMessagePage(
              inSeason(current.activity),
              inSeason(activityMessagesOnly(activityPage.items)),
              activityPage.nextCursor !== null,
              before.activity
            )
          ),
          posts: sortPosts(
            reconcileById(inSeason(current.posts), inSeason(postPage.items), before.posts)
          ),
          messagesCursor: messagePage.coversScreen
            ? current.messagesCursor
            : messagePage.nextCursor,
          activityCursor: activityPage.nextCursor,
          postsCursor: postPage.nextCursor,
          loading: false,
          error: null,
          earlierMessagesError: null,
          earlierActivityError: null,
          morePostsError: null,
        };
      };
      // Another load can start before React renders this one, and must see these items as on screen.
      stateRef.current = merge(stateRef.current);
      setState(merge);
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : 'Failed to load league social activity.',
      }));
    }
  }, [apiRequest, followSeason, loadMessagesOnScreen, postSort]);

  const resync = useCallback((): Promise<void> => {
    if (resyncPromiseRef.current) return resyncPromiseRef.current;

    const request = loadInitial().finally(() => {
      if (resyncPromiseRef.current === request) {
        resyncPromiseRef.current = null;
      }
    });
    resyncPromiseRef.current = request;
    return request;
  }, [loadInitial]);

  const loadInitialRef = useRef(loadInitial);
  loadInitialRef.current = loadInitial;
  const resyncRef = useRef(resync);
  resyncRef.current = resync;

  useEffect(() => {
    void resync();
  }, [resync]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const catchUp = useCallback(async (): Promise<void> => {
    if (resyncPromiseRef.current) return;
    let summary: LeagueSocialSummary;
    try {
      summary = await apiRequest<LeagueSocialSummary>('/summary');
    } catch {
      // The next tick retries; a transient failure must not replace content already on screen.
      return;
    }
    const known = stateRef.current.summary;
    const channels: SocialChannel[] = ['chat', 'board', 'activity'];
    const advanced =
      known?.seasonId !== summary.seasonId ||
      channels.some((channel) => summary.latestSequence[channel] > known.latestSequence[channel]);
    if (advanced) {
      await resync();
      return;
    }
    setState((current) => ({ ...current, summary: reconcileSummary(current.summary, summary) }));
  }, [apiRequest, resync]);

  useEffect(() => {
    if (realtimeLive) return;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void catchUp();
    }, SOCIAL_CATCH_UP_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [catchUp, realtimeLive]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && (!socket || socket.connected)) {
        void resync();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [resync, socket]);

  useEffect(() => {
    if (!socket || !leagueId) return;

    let cancelled = false;
    /** A load already in flight may have read too early, so wait for it and load again. */
    const resyncAfterCurrent = async (): Promise<void> => {
      await resyncPromiseRef.current;
      if (!cancelled) await resyncRef.current();
    };
    const payloadOf = <T>(value: T | SocialRealtimeEnvelope): T | null =>
      getRealtimePayload<T>(value, leagueId, leagueSocialRoomSeason(socket, leagueId));
    const handleRoomStatus = (status: LeagueSocialRoomStatus) => {
      if (cancelled) return;
      if (status !== 'live') {
        setRealtimeLive(false);
        if (status === 'refused') {
          setState((current) => ({
            ...current,
            loading: false,
            error: 'League social realtime authorization failed.',
          }));
        }
        return;
      }
      setRealtimeLive(true);
      // Reported on the first join, after every reconnect and after a move to a new season: events
      // may have been missed.
      void resyncAfterCurrent();
    };

    // Applies league chat's events; skips a DM's or group's; resyncs when league chat's id is unknown.
    const isLeagueChatEvent = (value: unknown): boolean => {
      const action = leagueChatEventAction(value, stateRef.current.summary);
      if (action === 'resync') void resyncAfterCurrent();
      return action === 'apply';
    };

    const handleMessage = (value: SocialMessage | SocialRealtimeEnvelope) => {
      const payload = payloadOf<SocialMessage>(value);
      if (!payload?.id || !payload.createdAt || payload.type === 'system') return;
      if (!isLeagueChatEvent(value)) return;
      const sequence = getRealtimeSequence(value);
      const isOwn = Boolean(currentUserId && payload.author?.userId === currentUserId);
      const message = { ...payload, isOwn };
      setState((current) => ({
        ...current,
        summary: updateRealtimeSummary(current.summary, 'chat', sequence, isOwn),
        messages: upsertMessage(current.messages, message),
      }));
    };
    const handleActivity = (value: SocialMessage | SocialRealtimeEnvelope) => {
      const payload = payloadOf<SocialMessage>(value);
      if (!payload?.id || !payload.createdAt || payload.type !== 'system') return;
      const sequence = getRealtimeSequence(value);
      setState((current) => ({
        ...current,
        summary: updateRealtimeSummary(current.summary, 'activity', sequence, false),
        activity: sortMessages(upsertById(current.activity, { ...payload, isOwn: false })),
      }));
    };
    const handlePost = (value: SocialPost | SocialRealtimeEnvelope) => {
      const payload = payloadOf<SocialPost>(value);
      if (!payload?.id || !payload.latestActivityAt) return;
      const sequence = getRealtimeSequence(value);
      const isOwn = Boolean(currentUserId && payload.author?.userId === currentUserId);
      const post = { ...payload, isOwn };
      setState((current) => ({
        ...current,
        summary: updateRealtimeSummary(current.summary, 'board', sequence, isOwn),
        posts: sortPosts(upsertById(current.posts, post)),
      }));
    };
    const handleReply = (value: SocialReply | SocialRealtimeEnvelope) => {
      const payload = payloadOf<SocialReply>(value);
      if (!payload?.id || !payload.postId) return;
      const sequence = getRealtimeSequence(value);
      const isOwn = Boolean(currentUserId && payload.author?.userId === currentUserId);
      const reply = { ...payload, isOwn };
      setState((current) => {
        const thread = current.threads[reply.postId];
        const replyAlreadyLoaded = Boolean(
          thread?.items.some((candidate) => candidate.id === reply.id)
        );
        return {
          ...current,
          summary: updateRealtimeSummary(current.summary, 'board', sequence, isOwn),
          threads: thread
            ? {
                ...current.threads,
                [reply.postId]: {
                  ...thread,
                  items: upsertById(thread.items, reply),
                },
              }
            : current.threads,
          posts: current.posts.map((post) =>
            post.id === reply.postId
              ? {
                  ...post,
                  replyCount: replyAlreadyLoaded ? post.replyCount : post.replyCount + 1,
                  latestActivityAt: reply.createdAt,
                }
              : post
          ),
        };
      });
    };
    const handleModeration = (value?: SocialRealtimeEnvelope) => {
      // An edited or removed chat message arrives whole: apply it in place. Anything else (posts,
      // replies, restores, mutes) reloads the snapshot.
      const payload = value ? payloadOf<SocialMessage>(value) : null;
      if (value && (!payload || !isLeagueChatEvent(value))) return;
      if (payload?.id && payload.createdAt && payload.type === 'member') {
        const isOwn = Boolean(currentUserId && payload.author?.userId === currentUserId);
        setState((current) =>
          current.messages.some((message) => message.id === payload.id)
            ? {
                ...current,
                messages: upsertMessage(current.messages, { ...payload, isOwn }),
              }
            : current
        );
        return;
      }
      // An open discussion is not part of the snapshot, so its reply is changed here as well.
      const reply = value ? payloadOf<SocialReply>(value) : null;
      if (reply?.id && reply.postId) {
        const isOwn = Boolean(currentUserId && reply.author?.userId === currentUserId);
        setState((current) =>
          current.threads[reply.postId]?.items.some((item) => item.id === reply.id)
            ? withUpdatedReply(current, { ...reply, isOwn })
            : current
        );
      }
      void loadInitialRef.current();
    };
    const handleReaction = (value: SocialRealtimeEnvelope) => {
      const change = payloadOf<SocialReactionChange>(value);
      if (!change?.messageId || !isLeagueChatEvent(value)) return;
      setState((current) => ({ ...current, messages: applyReaction(current.messages, change) }));
    };
    const handleReadState = (value: SocialRealtimeEnvelope) => {
      const readState = payloadOf<{
        userId: string;
        channel: SocialChannel;
        sequence: number;
      }>(value);
      if (!readState || readState.userId !== currentUserId) return;
      if (!isLeagueChatEvent(value)) return;
      setState((current) => ({
        ...current,
        summary: current.summary
          ? {
              ...current.summary,
              unread: {
                ...current.summary.unread,
                [readState.channel]:
                  readState.sequence >= current.summary.latestSequence[readState.channel]
                    ? 0
                    : current.summary.unread[readState.channel],
              },
            }
          : current.summary,
      }));
    };

    socket.on('social:message', handleMessage);
    socket.on('social:activity', handleActivity);
    socket.on('social:post', handlePost);
    socket.on('social:reply', handleReply);
    socket.on('social:moderation', handleModeration);
    socket.on('social:reaction', handleReaction);
    socket.on('social:read-state', handleReadState);
    // The room is shared with the unread badge and the Trade Centre, so it is left only when the
    // last of them unsubscribes.
    const leaveRoom = subscribeLeagueSocialRoom(socket, leagueId, handleRoomStatus);

    return () => {
      cancelled = true;
      setRealtimeLive(false);
      socket.off('social:message', handleMessage);
      socket.off('social:activity', handleActivity);
      socket.off('social:post', handlePost);
      socket.off('social:reply', handleReply);
      socket.off('social:moderation', handleModeration);
      socket.off('social:reaction', handleReaction);
      socket.off('social:read-state', handleReadState);
      leaveRoom();
    };
  }, [currentUserId, leagueId, socket]);

  const loadEarlierMessages = useCallback(async (): Promise<void> => {
    if (!state.messagesCursor || state.loadingEarlierMessages) return;
    setState((current) => ({
      ...current,
      loadingEarlierMessages: true,
      earlierMessagesError: null,
    }));
    try {
      const page = await apiRequest<SocialCursorPage<SocialMessage>>(
        `/messages?limit=50&cursor=${encodeURIComponent(state.messagesCursor)}`
      );
      setState((current) => {
        // A resync moved the cursor while this page loaded: adding it would leave a hidden gap.
        if (current.messagesCursor !== state.messagesCursor) {
          return { ...current, loadingEarlierMessages: false };
        }
        return {
          ...current,
          messages: sortMessages([
            ...page.items,
            ...current.messages.filter(
              (message) => !page.items.some((candidate) => candidate.id === message.id)
            ),
          ]),
          messagesCursor: page.nextCursor,
          loadingEarlierMessages: false,
        };
      });
    } catch (error) {
      setState((current) => ({
        ...current,
        loadingEarlierMessages: false,
        earlierMessagesError:
          error instanceof Error ? error.message : 'Failed to load earlier messages.',
      }));
    }
  }, [apiRequest, state.loadingEarlierMessages, state.messagesCursor]);

  const loadEarlierActivity = useCallback(async (): Promise<void> => {
    if (!state.activityCursor || state.loadingEarlierActivity) return;
    setState((current) => ({
      ...current,
      loadingEarlierActivity: true,
      earlierActivityError: null,
    }));
    try {
      const page = await apiRequest<SocialCursorPage<SocialMessage>>(
        `/activity?limit=50&cursor=${encodeURIComponent(state.activityCursor)}`
      );
      setState((current) => ({
        ...current,
        activity: sortMessages([
          ...activityMessagesOnly(page.items),
          ...current.activity.filter(
            (message) => !page.items.some((candidate) => candidate.id === message.id)
          ),
        ]),
        activityCursor: page.nextCursor,
        loadingEarlierActivity: false,
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        loadingEarlierActivity: false,
        earlierActivityError:
          error instanceof Error ? error.message : 'Failed to load earlier league activity.',
      }));
    }
  }, [apiRequest, state.activityCursor, state.loadingEarlierActivity]);

  const loadMorePosts = useCallback(async (): Promise<void> => {
    if (!state.postsCursor || state.loadingMorePosts) return;
    setState((current) => ({ ...current, loadingMorePosts: true, morePostsError: null }));
    try {
      const page = await apiRequest<SocialCursorPage<SocialPost>>(
        `/posts?limit=30&sort=${postSort}&cursor=${encodeURIComponent(state.postsCursor)}`
      );
      setState((current) => ({
        ...current,
        posts: sortPosts([
          ...current.posts,
          ...page.items.filter(
            (post) => !current.posts.some((candidate) => candidate.id === post.id)
          ),
        ]),
        postsCursor: page.nextCursor,
        loadingMorePosts: false,
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        loadingMorePosts: false,
        morePostsError: error instanceof Error ? error.message : 'Failed to load more posts.',
      }));
    }
  }, [apiRequest, postSort, state.loadingMorePosts, state.postsCursor]);

  const sendMessage = useCallback(
    async (input: CreateSocialMessageInput): Promise<SocialMessage> => {
      setState((current) => ({ ...current, sendingMessage: true, submitError: null }));
      try {
        const message = await apiRequest<SocialMessage>('/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        followSeason(message.seasonId);
        setState((current) => ({
          ...current,
          messages: upsertMessage(current.messages, message),
          sendingMessage: false,
        }));
        return message;
      } catch (error) {
        setState((current) => ({
          ...current,
          sendingMessage: false,
          submitError: error instanceof Error ? error.message : 'Failed to send message.',
        }));
        throw error;
      }
    },
    [apiRequest, followSeason]
  );

  const createPost = useCallback(
    async (input: Omit<CreateSocialPostInput, 'idempotencyKey'>): Promise<SocialPost> => {
      // A retry of the same draft keeps its key, so a post whose response was lost is not made twice.
      const draft = JSON.stringify(input);
      if (postAttemptRef.current?.draft !== draft) {
        postAttemptRef.current = { draft, idempotencyKey: createIdempotencyKey('post') };
      }
      const { idempotencyKey } = postAttemptRef.current;
      setState((current) => ({ ...current, creatingPost: true, submitError: null }));
      try {
        const post = await apiRequest<SocialPost>('/posts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...input,
            idempotencyKey,
          } satisfies CreateSocialPostInput),
        });
        postAttemptRef.current = null;
        followSeason(post.seasonId);
        setState((current) => ({
          ...current,
          posts: sortPosts(upsertById(current.posts, post)),
          creatingPost: false,
        }));
        return post;
      } catch (error) {
        setState((current) => ({
          ...current,
          creatingPost: false,
          submitError: error instanceof Error ? error.message : 'Failed to create post.',
        }));
        throw error;
      }
    },
    [apiRequest, followSeason]
  );

  const updatePost = useCallback(
    async (
      postId: string,
      input: { title?: string; body?: string; isPinned?: boolean; isLocked?: boolean }
    ): Promise<SocialPost> => {
      const post = await apiRequest<SocialPost>(`/posts/${encodeURIComponent(postId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      setState((current) => ({
        ...current,
        posts: sortPosts(upsertById(current.posts, post)),
      }));
      return post;
    },
    [apiRequest]
  );

  const deletePost = useCallback(
    async (postId: string): Promise<SocialPost> => {
      const post = await apiRequest<SocialPost>(`/posts/${encodeURIComponent(postId)}`, {
        method: 'DELETE',
      });
      setState((current) => ({
        ...current,
        posts: sortPosts(upsertById(current.posts, post)),
      }));
      return post;
    },
    [apiRequest]
  );

  const updatePreferences = useCallback(
    async (preferences: SocialNotificationPreferences): Promise<SocialNotificationPreferences> => {
      const updated = await apiRequest<SocialNotificationPreferences>('/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preferences),
      });
      setState((current) => ({
        ...current,
        summary: current.summary
          ? {
              ...current.summary,
              preferences: updated,
            }
          : current.summary,
      }));
      return updated;
    },
    [apiRequest]
  );

  const acceptStandards = useCallback(async (): Promise<void> => {
    await apiRequest<{ acceptedAt: string }>('/standards', { method: 'POST' });
    setState((current) => ({
      ...current,
      summary: current.summary
        ? {
            ...current.summary,
            standardsAccepted: true,
            canPublish: !current.summary.mutedUntil,
          }
        : current.summary,
      submitError: null,
    }));
  }, [apiRequest]);

  const editMessage = useCallback(
    async (messageId: string, content: string): Promise<void> => {
      const message = await apiRequest<SocialMessage>(
        `/messages/${encodeURIComponent(messageId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content }),
        }
      );
      setState((current) => ({
        ...current,
        messages: upsertMessage(current.messages, message),
      }));
    },
    [apiRequest]
  );

  const deleteMessage = useCallback(
    async (messageId: string): Promise<void> => {
      const message = await apiRequest<SocialMessage>(
        `/messages/${encodeURIComponent(messageId)}`,
        { method: 'DELETE' }
      );
      setState((current) => ({
        ...current,
        messages: upsertMessage(current.messages, message),
      }));
    },
    [apiRequest]
  );

  const reactToMessage = useCallback(
    async (messageId: string, emoji: SocialReactionEmoji, reacted: boolean): Promise<void> => {
      const change = await apiRequest<SocialReactionChange>(
        `/messages/${encodeURIComponent(messageId)}/reactions`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emoji, reacted }),
        }
      );
      setState((current) => ({ ...current, messages: applyReaction(current.messages, change) }));
    },
    [apiRequest]
  );

  const blockCoach = useCallback(
    async (memberId: string): Promise<void> => {
      await apiRequest('/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId }),
      });
      // A load that began before the block could bring their messages back, so it finishes first.
      await resyncPromiseRef.current;
      const withoutCoach = (current: LeagueSocialState): LeagueSocialState => {
        const notTheirs = (item: { author: SocialAuthor | null }) =>
          item.author?.memberId !== memberId;
        return {
          ...current,
          messages: current.messages.filter(notTheirs),
          posts: current.posts.filter(notTheirs),
          threads: Object.fromEntries(
            Object.entries(current.threads).map(([postId, thread]) => [
              postId,
              { ...thread, items: thread.items.filter(notTheirs) },
            ])
          ),
        };
      };
      stateRef.current = withoutCoach(stateRef.current);
      setState(withoutCoach);
      window.dispatchEvent(new CustomEvent('statly:social-read', { detail: { leagueId } }));
      await resync();
    },
    [apiRequest, leagueId, resync]
  );

  const reportContent = useCallback(
    async (
      contentType: SocialReportContentType,
      contentId: string,
      reason: SocialReportReason,
      details?: string
    ): Promise<void> => {
      await apiRequest('/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentType, contentId, reason, details }),
      });
    },
    [apiRequest]
  );

  const moderateContent = useCallback(
    async (
      contentType: 'message' | 'post' | 'reply',
      contentId: string,
      reason: string
    ): Promise<void> => {
      const updated = await apiRequest<SocialMessage | SocialPost | SocialReply>('/moderation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', contentType, contentId, reason }),
      });
      setState((current) => {
        if (contentType === 'message') {
          return {
            ...current,
            messages: sortMessages(upsertById(current.messages, updated as SocialMessage)),
          };
        }
        if (contentType === 'post') {
          return {
            ...current,
            posts: sortPosts(upsertById(current.posts, updated as SocialPost)),
          };
        }
        return withUpdatedReply(current, updated as SocialReply);
      });
    },
    [apiRequest]
  );

  const changeReply = useCallback(
    async (replyId: string, init: RequestInit): Promise<void> => {
      const reply = await apiRequest<SocialReply>(`/replies/${encodeURIComponent(replyId)}`, init);
      setState((current) => withUpdatedReply(current, reply));
    },
    [apiRequest]
  );

  const editReply = useCallback(
    (replyId: string, body: string): Promise<void> =>
      changeReply(replyId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      }),
    [changeReply]
  );

  const deleteReply = useCallback(
    (replyId: string): Promise<void> => changeReply(replyId, { method: 'DELETE' }),
    [changeReply]
  );

  const loadReplies = useCallback(
    async (postId: string, loadMore = false): Promise<void> => {
      const thread = state.threads[postId];
      if (thread?.loading || (loadMore && !thread?.nextCursor)) return;
      setState((current) => ({
        ...current,
        threads: {
          ...current.threads,
          [postId]: {
            items: current.threads[postId]?.items ?? [],
            nextCursor: current.threads[postId]?.nextCursor ?? null,
            loading: true,
            error: null,
          },
        },
      }));
      try {
        const cursor =
          loadMore && thread?.nextCursor ? `&cursor=${encodeURIComponent(thread.nextCursor)}` : '';
        const response = await apiRequest<SocialCursorPage<SocialReply> | SocialPostThread>(
          `/posts/${encodeURIComponent(postId)}/replies?limit=50${cursor}`
        );
        const page = 'post' in response ? response.replies : response;
        setState((current) => {
          const existing = loadMore ? (current.threads[postId]?.items ?? []) : [];
          return {
            ...current,
            posts:
              'post' in response
                ? sortPosts(upsertById(current.posts, response.post))
                : current.posts,
            threads: {
              ...current.threads,
              [postId]: {
                items: upsertReplies(existing, page.items),
                nextCursor: page.nextCursor,
                loading: false,
                error: null,
              },
            },
          };
        });
      } catch (error) {
        setState((current) => ({
          ...current,
          threads: {
            ...current.threads,
            [postId]: {
              items: current.threads[postId]?.items ?? [],
              nextCursor: current.threads[postId]?.nextCursor ?? null,
              loading: false,
              error: error instanceof Error ? error.message : 'Failed to load replies.',
            },
          },
        }));
      }
    },
    [apiRequest, state.threads]
  );

  const createReply = useCallback(
    async (postId: string, body: string, idempotencyKey: string): Promise<void> => {
      setState((current) => ({ ...current, submitError: null }));
      try {
        const input: CreateSocialReplyInput = {
          body,
          idempotencyKey,
        };
        const reply = await apiRequest<SocialReply>(
          `/posts/${encodeURIComponent(postId)}/replies`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
          }
        );
        setState((current) => {
          const thread = current.threads[postId] ?? {
            items: [],
            nextCursor: null,
            loading: false,
            error: null,
          };
          return {
            ...current,
            threads: {
              ...current.threads,
              [postId]: { ...thread, items: upsertReplies(thread.items, [reply]) },
            },
          };
        });
      } catch (error) {
        setState((current) => ({
          ...current,
          submitError: error instanceof Error ? error.message : 'Failed to send reply.',
        }));
        throw error;
      }
    },
    [apiRequest]
  );

  const markRead = useCallback(
    async (channel: SocialChannel): Promise<void> => {
      const summary = state.summary;
      if (!summary || summary.unread[channel] === 0) return;

      const sequence = summary.latestSequence[channel];
      if ((inFlightReadSequences.current[channel] ?? -1) >= sequence) return;
      inFlightReadSequences.current[channel] = sequence;

      setState((current) => {
        if (!current.summary || current.summary.latestSequence[channel] > sequence) return current;
        return {
          ...current,
          summary: {
            ...current.summary,
            unread: { ...current.summary.unread, [channel]: 0 },
          },
        };
      });

      try {
        const readState = await apiRequest<{ channel: SocialChannel; sequence: number }>(
          '/read-state',
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channel, sequence }),
          }
        );
        setState((current) => {
          if (
            !current.summary ||
            readState.sequence < current.summary.latestSequence[readState.channel]
          ) {
            return current;
          }
          return {
            ...current,
            summary: {
              ...current.summary,
              unread: { ...current.summary.unread, [readState.channel]: 0 },
            },
          };
        });
      } catch {
        void catchUp();
      } finally {
        if (inFlightReadSequences.current[channel] === sequence) {
          delete inFlightReadSequences.current[channel];
        }
      }
    },
    [apiRequest, catchUp, state.summary]
  );

  return {
    ...state,
    clearSubmitError,
    retry: loadInitial,
    loadEarlierMessages,
    loadEarlierActivity,
    loadMorePosts,
    sendMessage,
    createPost,
    updatePost,
    deletePost,
    updatePreferences,
    acceptStandards,
    editMessage,
    deleteMessage,
    reactToMessage,
    reportContent,
    blockCoach,
    moderateContent,
    loadReplies,
    createReply,
    editReply,
    deleteReply,
    markRead,
    postSort,
    setPostSort,
  };
}

/** An edited or removed reply, in the thread it belongs to if that thread is loaded. */
function withUpdatedReply(current: LeagueSocialState, reply: SocialReply): LeagueSocialState {
  const thread = current.threads[reply.postId];
  if (!thread) return current;
  return {
    ...current,
    threads: {
      ...current.threads,
      [reply.postId]: { ...thread, items: upsertReplies(thread.items, [reply]) },
    },
  };
}

function upsertReplies(existing: SocialReply[], incoming: SocialReply[]): SocialReply[] {
  const byId = new Map(existing.map((reply) => [reply.id, reply]));
  incoming.forEach((reply) => byId.set(reply.id, reply));
  return [...byId.values()].sort(
    (left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
  );
}
