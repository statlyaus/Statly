'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { applyReaction, keepReactions } from '@/lib/socialReactions';
import type {
  SocialConversationHideResult,
  SocialConversationList,
  SocialConversationMessageResult,
  SocialConversationOpenResult,
  SocialConversationSummary,
  SocialCursorPage,
  SocialGif,
  SocialMessage,
  SocialReactionChange,
  SocialReactionEmoji,
} from '@/types/social';

import { readApiData, sortMessages } from './socialApiData';

export type DirectConversationSummary = Extract<SocialConversationSummary, { kind: 'dm' }>;

export interface DraftDirectRecipient {
  memberId: string;
  teamName: string;
}

const DM_POLL_INTERVAL_MS = 10_000;

/** The open thread's messages and where "Load earlier" continues from: they always change together. */
interface LoadedMessages {
  items: SocialMessage[];
  cursor: string | null;
}

const NO_MESSAGES: LoadedMessages = { items: [], cursor: null };

function mergeMessages(existing: SocialMessage[], incoming: SocialMessage[]): SocialMessage[] {
  const byId = new Map<string, SocialMessage>();
  for (const message of existing) {
    byId.set(message.id, message);
  }
  for (const message of incoming) {
    byId.set(message.id, keepReactions(message, byId.get(message.id)));
  }
  return sortMessages(Array.from(byId.values()));
}

/**
 * Refreshes a thread with its newest page, keeping the earlier history already loaded. A page that
 * shares no message with the list would leave a hidden gap, so it replaces the list instead.
 */
function refreshMessages(
  current: LoadedMessages,
  page: SocialCursorPage<SocialMessage>
): LoadedMessages {
  const pageIds = new Set(page.items.map((message) => message.id));
  if (!current.items.some((message) => pageIds.has(message.id))) {
    return { items: sortMessages(page.items), cursor: page.nextCursor };
  }
  return { items: mergeMessages(current.items, page.items), cursor: current.cursor };
}

export function useDirectMessages({
  leagueId,
  currentUserId,
  active,
  linkedConversationId = null,
  onConversationChange,
}: {
  leagueId: string;
  currentUserId?: string;
  active: boolean;
  /** The thread the page's address names, followed when it changes. */
  linkedConversationId?: string | null;
  /** Puts the open thread in the address. */
  onConversationChange?: (conversationId: string | null) => void;
}) {
  const [conversations, setConversations] = useState<DirectConversationSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [draftRecipient, setDraftRecipient] = useState<DraftDirectRecipient | null>(null);

  const [{ items: messages, cursor: messagesCursor }, setLoaded] = useState(NO_MESSAGES);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [earlierError, setEarlierError] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [openingCoach, setOpeningCoach] = useState(false);
  const [hidingConversationId, setHidingConversationId] = useState<string | null>(null);

  const latestSequenceRef = useRef<number>(0);
  const activeConversationIdRef = useRef<string | null>(null);
  activeConversationIdRef.current = activeConversationId;
  const draftRecipientRef = useRef<DraftDirectRecipient | null>(null);
  draftRecipientRef.current = draftRecipient;

  const socialUrl = `/api/leagues/${encodeURIComponent(leagueId)}/social`;
  const baseUrl = `${socialUrl}/conversations`;

  const loadMessages = useCallback(
    async (conversationId: string, options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoadingMessages(true);
        setMessagesError(null);
      }
      try {
        const response = await authenticatedFetch(
          `${baseUrl}/${encodeURIComponent(conversationId)}/messages`,
          { cache: 'no-store' },
          currentUserId
        );
        const page = await readApiData<SocialCursorPage<SocialMessage>>(response);
        if (activeConversationIdRef.current !== conversationId) return;
        setLoaded((current) => refreshMessages(current, page));
        setMessagesError(null);
      } catch (error) {
        if (activeConversationIdRef.current !== conversationId) return;
        if (!options?.silent) {
          setMessagesError(
            error instanceof Error ? error.message : 'Could not load direct messages.'
          );
        }
      } finally {
        if (!options?.silent && activeConversationIdRef.current === conversationId) {
          setLoadingMessages(false);
        }
      }
    },
    [baseUrl, currentUserId]
  );

  const loadConversations = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoadingList(true);
        setListError(null);
      }
      try {
        const response = await authenticatedFetch(baseUrl, { cache: 'no-store' }, currentUserId);
        const data = await readApiData<SocialConversationList>(response);
        const dms = data.conversations.filter(
          (item): item is DirectConversationSummary => item.kind === 'dm'
        );
        const previousSequence = latestSequenceRef.current;
        latestSequenceRef.current = data.latestSequence;
        setConversations(dms);
        setListError(null);

        if (activeConversationIdRef.current && data.latestSequence > previousSequence) {
          void loadMessages(activeConversationIdRef.current, { silent: true });
        }
      } catch (error) {
        if (!options?.silent) {
          setListError(
            error instanceof Error ? error.message : 'Could not load direct message conversations.'
          );
        }
      } finally {
        if (!options?.silent) {
          setLoadingList(false);
        }
      }
    },
    [baseUrl, currentUserId, loadMessages]
  );

  const markRead = useCallback(
    async (conversationId: string) => {
      try {
        await authenticatedFetch(
          `${baseUrl}/${encodeURIComponent(conversationId)}/read`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          },
          currentUserId
        );
        setConversations((current) =>
          current.map((conversation) =>
            conversation.id === conversationId ? { ...conversation, unread: 0 } : conversation
          )
        );
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('statly:social-read', { detail: { leagueId } }));
        }
      } catch {
        // Read receipt failure should not disrupt reading the thread.
      }
    },
    [baseUrl, currentUserId, leagueId]
  );

  useEffect(() => {
    if (!active) return;
    void loadConversations();
  }, [active, loadConversations]);

  useEffect(() => {
    if (!active) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadConversations({ silent: true });
      }
    }, DM_POLL_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [active, loadConversations]);

  // Reading a thread is seeing its newest message from the other coach: on opening it, when a poll
  // brings one in, or when the panel is shown again.
  const newestReceivedId = messages.filter((message) => !message.isOwn).at(-1)?.id;
  useEffect(() => {
    if (!active || !activeConversationId || !newestReceivedId) return;
    void markRead(activeConversationId);
  }, [active, activeConversationId, markRead, newestReceivedId]);

  /** Clears the thread on screen. A request still running for it no longer holds up the next one. */
  const resetThread = useCallback(() => {
    setLoaded(NO_MESSAGES);
    setMessagesError(null);
    setEarlierError(null);
    setLoadingMessages(false);
    setLoadingEarlier(false);
    setSending(false);
    setSubmitError(null);
  }, []);

  const showConversation = useCallback(
    async (conversationId: string) => {
      setDraftRecipient(null);
      setActiveConversationId(conversationId);
      // The next render sets this too; the page being loaded must not arrive before it does.
      activeConversationIdRef.current = conversationId;
      resetThread();
      await loadMessages(conversationId);
    },
    [loadMessages, resetThread]
  );

  const openConversation = useCallback(
    async (conversationId: string) => {
      onConversationChange?.(conversationId);
      // Shown now, not once the address has changed: that takes a moment, and the press feels late.
      await showConversation(conversationId);
    },
    [onConversationChange, showConversation]
  );

  const showInbox = useCallback(() => {
    setActiveConversationId(null);
    setDraftRecipient(null);
    resetThread();
  }, [resetThread]);

  const closeThread = useCallback(() => {
    showInbox();
    if (activeConversationIdRef.current) onConversationChange?.(null);
  }, [onConversationChange, showInbox]);

  // Back, Forward, a reload or a link changes the address without going through the functions above.
  const followedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (followedIdRef.current === linkedConversationId) return;
    followedIdRef.current = linkedConversationId;
    if (!linkedConversationId) showInbox();
    else if (activeConversationIdRef.current !== linkedConversationId) {
      void showConversation(linkedConversationId);
    }
  }, [linkedConversationId, showConversation, showInbox]);

  const openRequestRef = useRef(0);
  const startConversationWithCoach = useCallback(
    async (recipient: DraftDirectRecipient) => {
      // Asked for again before the answer came: only the last coach asked for is opened.
      const request = (openRequestRef.current += 1);
      setOpeningCoach(true);
      setSubmitError(null);
      setListError(null);
      try {
        const response = await authenticatedFetch(
          `${baseUrl}/direct/open`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ memberId: recipient.memberId }),
          },
          currentUserId
        );
        const result = await readApiData<SocialConversationOpenResult>(response);
        if (openRequestRef.current !== request) return;
        if (result.conversationId) {
          await loadConversations({ silent: true });
          if (openRequestRef.current !== request) return;
          await openConversation(result.conversationId);
        } else {
          setActiveConversationId(null);
          setDraftRecipient(recipient);
          resetThread();
        }
      } catch (error) {
        if (openRequestRef.current !== request) return;
        setListError(error instanceof Error ? error.message : 'Could not open direct message.');
      } finally {
        if (openRequestRef.current === request) setOpeningCoach(false);
      }
    },
    [baseUrl, currentUserId, loadConversations, openConversation, resetThread]
  );

  const loadEarlierMessages = useCallback(async () => {
    if (!activeConversationId || !messagesCursor || loadingEarlier) return;
    setLoadingEarlier(true);
    setEarlierError(null);
    try {
      const response = await authenticatedFetch(
        `${baseUrl}/${encodeURIComponent(activeConversationId)}/messages?cursor=${encodeURIComponent(messagesCursor)}`,
        { cache: 'no-store' },
        currentUserId
      );
      const page = await readApiData<SocialCursorPage<SocialMessage>>(response);
      // The page belongs only where it was asked for: another thread, or this one reloaded, has a
      // different cursor.
      setLoaded((current) =>
        current.cursor === messagesCursor
          ? { items: mergeMessages(page.items, current.items), cursor: page.nextCursor }
          : current
      );
    } catch (error) {
      if (activeConversationIdRef.current !== activeConversationId) return;
      setEarlierError(
        error instanceof Error ? error.message : 'Could not load earlier direct messages.'
      );
    } finally {
      if (activeConversationIdRef.current === activeConversationId) setLoadingEarlier(false);
    }
  }, [activeConversationId, baseUrl, currentUserId, loadingEarlier, messagesCursor]);

  const sendMessage = useCallback(
    async (content: string, idempotencyKey: string, gif?: SocialGif) => {
      // The coach may open another thread, or go back to the inbox, before this starts or is answered.
      // A first message turns its draft into a conversation, which is still the same thread.
      const stillInThread = () =>
        activeConversationId
          ? activeConversationIdRef.current === activeConversationId
          : draftRecipient !== null && draftRecipientRef.current === draftRecipient;
      if (stillInThread()) {
        setSending(true);
        setSubmitError(null);
      }
      try {
        if (activeConversationId) {
          const response = await authenticatedFetch(
            `${baseUrl}/${encodeURIComponent(activeConversationId)}/messages`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ content, gif, idempotencyKey }),
            },
            currentUserId
          );
          const result = await readApiData<SocialConversationMessageResult>(response);
          if (stillInThread()) {
            setLoaded((current) => ({
              ...current,
              items: mergeMessages(current.items, [result.message]),
            }));
          }
          void loadConversations({ silent: true });
          return result.message;
        }

        if (draftRecipient) {
          const response = await authenticatedFetch(
            `${baseUrl}/direct`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                memberId: draftRecipient.memberId,
                content,
                gif,
                idempotencyKey,
              }),
            },
            currentUserId
          );
          const result = await readApiData<SocialConversationMessageResult>(response);
          if (stillInThread()) {
            // The recipient stays until the list has this conversation, so the box is still theirs.
            setActiveConversationId(result.conversationId);
            setLoaded((current) => ({
              ...current,
              items: mergeMessages(current.items, [result.message]),
            }));
            // Messages sent in quick succession all answer here; only the first changes the address.
            if (!activeConversationIdRef.current) onConversationChange?.(result.conversationId);
          }
          void loadConversations({ silent: true });
          return result.message;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not send direct message.';
        if (stillInThread()) setSubmitError(message);
        throw error;
      } finally {
        if (stillInThread()) setSending(false);
      }
    },
    [
      activeConversationId,
      baseUrl,
      currentUserId,
      draftRecipient,
      loadConversations,
      onConversationChange,
    ]
  );

  /** Sends a change to one message and shows the result where that message is on screen. */
  const changeMessage = useCallback(
    async (path: string, init: RequestInit) => {
      const response = await authenticatedFetch(`${socialUrl}${path}`, init, currentUserId);
      const updated = await readApiData<SocialMessage>(response);
      setLoaded((current) => ({
        ...current,
        items: current.items.map((message) =>
          message.id === updated.id ? keepReactions(updated, message) : message
        ),
      }));
      void loadConversations({ silent: true });
    },
    [currentUserId, loadConversations, socialUrl]
  );

  const editMessage = useCallback(
    (messageId: string, content: string) =>
      changeMessage(`/messages/${encodeURIComponent(messageId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      }),
    [changeMessage]
  );

  const deleteMessage = useCallback(
    (messageId: string) =>
      changeMessage(`/messages/${encodeURIComponent(messageId)}`, { method: 'DELETE' }),
    [changeMessage]
  );

  const reactToMessage = useCallback(
    async (messageId: string, emoji: SocialReactionEmoji, reacted: boolean) => {
      const response = await authenticatedFetch(
        `${socialUrl}/messages/${encodeURIComponent(messageId)}/reactions`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emoji, reacted }),
        },
        currentUserId
      );
      const change = await readApiData<SocialReactionChange>(response);
      setLoaded((current) => ({ ...current, items: applyReaction(current.items, change) }));
    },
    [currentUserId, socialUrl]
  );

  /** A commissioner's removal, with its reason. */
  const removeMessage = useCallback(
    (messageId: string, reason: string) =>
      changeMessage('/moderation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'remove',
          contentType: 'message',
          contentId: messageId,
          reason,
        }),
      }),
    [changeMessage]
  );

  const hideConversation = useCallback(
    async (conversationId: string) => {
      setHidingConversationId(conversationId);
      setListError(null);
      try {
        const response = await authenticatedFetch(
          `${baseUrl}/${encodeURIComponent(conversationId)}/hide`,
          { method: 'POST' },
          currentUserId
        );
        await readApiData<SocialConversationHideResult>(response);
        setConversations((current) =>
          current.filter((conversation) => conversation.id !== conversationId)
        );
        if (activeConversationIdRef.current === conversationId) closeThread();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('statly:social-read', { detail: { leagueId } }));
        }
      } catch (error) {
        setListError(error instanceof Error ? error.message : 'Could not hide conversation.');
      } finally {
        setHidingConversationId(null);
      }
    },
    [baseUrl, closeThread, currentUserId, leagueId]
  );

  const totalUnread = conversations.reduce((sum, item) => sum + item.unread, 0);
  const activeConversation = conversations.find((item) => item.id === activeConversationId) ?? null;

  return {
    conversations,
    totalUnread,
    loadingList,
    listError,
    activeConversationId,
    activeConversation,
    draftRecipient,
    messages,
    messagesCursor,
    loadingMessages,
    loadingEarlier,
    messagesError,
    earlierError,
    sending,
    submitError,
    openingCoach,
    hidingConversationId,
    clearSubmitError: () => setSubmitError(null),
    refreshConversations: () => loadConversations(),
    openConversation,
    /** Loads the open thread again after it failed to load. */
    retryMessages: () => activeConversationId && void loadMessages(activeConversationId),
    showInbox,
    startConversationWithCoach,
    loadEarlierMessages,
    sendMessage,
    editMessage,
    deleteMessage,
    reactToMessage,
    removeMessage,
    hideConversation,
    closeThread,
  };
}
