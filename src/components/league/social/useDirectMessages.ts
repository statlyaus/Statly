'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type {
  SocialConversationHideResult,
  SocialConversationList,
  SocialConversationMessageResult,
  SocialConversationOpenResult,
  SocialConversationSummary,
  SocialCursorPage,
  SocialMessage,
} from '@/types/social';

export type DirectConversationSummary = Extract<SocialConversationSummary, { kind: 'dm' }>;

export interface DraftDirectRecipient {
  memberId: string;
  teamName: string;
}

const DM_POLL_INTERVAL_MS = 10_000;

async function readApiData<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    error?: string | { message?: string };
  } | null;

  if (!response.ok || body?.success !== true || body.data === undefined) {
    const errorMessage =
      typeof body?.error === 'string'
        ? body.error
        : body?.error?.message || `Request failed (${response.status})`;
    throw new Error(errorMessage);
  }

  return body.data;
}

function sortMessages(messages: SocialMessage[]): SocialMessage[] {
  return [...messages].sort(
    (left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
  );
}

function mergeMessages(existing: SocialMessage[], incoming: SocialMessage[]): SocialMessage[] {
  const byId = new Map<string, SocialMessage>();
  for (const message of existing) {
    byId.set(message.id, message);
  }
  for (const message of incoming) {
    byId.set(message.id, message);
  }
  return sortMessages(Array.from(byId.values()));
}

export function useDirectMessages({
  leagueId,
  currentUserId,
  active,
}: {
  leagueId: string;
  currentUserId?: string;
  active: boolean;
}) {
  const [conversations, setConversations] = useState<DirectConversationSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [draftRecipient, setDraftRecipient] = useState<DraftDirectRecipient | null>(null);

  const [messages, setMessages] = useState<SocialMessage[]>([]);
  const [messagesCursor, setMessagesCursor] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [openingCoach, setOpeningCoach] = useState(false);
  const [hidingConversationId, setHidingConversationId] = useState<string | null>(null);

  const latestSequenceRef = useRef<number>(0);
  const activeConversationIdRef = useRef<string | null>(null);
  activeConversationIdRef.current = activeConversationId;

  const baseUrl = `/api/leagues/${encodeURIComponent(leagueId)}/social/conversations`;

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
        setMessages(sortMessages(page.items));
        setMessagesCursor(page.nextCursor);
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

        if (
          options?.silent &&
          activeConversationIdRef.current &&
          data.latestSequence > previousSequence
        ) {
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

  const openConversation = useCallback(
    async (conversationId: string) => {
      setDraftRecipient(null);
      setActiveConversationId(conversationId);
      setMessages([]);
      setMessagesCursor(null);
      setSubmitError(null);
      await loadMessages(conversationId);
      await markRead(conversationId);
    },
    [loadMessages, markRead]
  );

  const startConversationWithCoach = useCallback(
    async (recipient: DraftDirectRecipient) => {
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
        if (result.conversationId) {
          await loadConversations({ silent: true });
          await openConversation(result.conversationId);
        } else {
          setActiveConversationId(null);
          setDraftRecipient(recipient);
          setMessages([]);
          setMessagesCursor(null);
          setMessagesError(null);
        }
      } catch (error) {
        setListError(error instanceof Error ? error.message : 'Could not open direct message.');
      } finally {
        setOpeningCoach(false);
      }
    },
    [baseUrl, currentUserId, loadConversations, openConversation]
  );

  const loadEarlierMessages = useCallback(async () => {
    if (!activeConversationId || !messagesCursor || loadingEarlier) return;
    setLoadingEarlier(true);
    try {
      const response = await authenticatedFetch(
        `${baseUrl}/${encodeURIComponent(activeConversationId)}/messages?cursor=${encodeURIComponent(messagesCursor)}`,
        { cache: 'no-store' },
        currentUserId
      );
      const page = await readApiData<SocialCursorPage<SocialMessage>>(response);
      setMessages((current) => mergeMessages(page.items, current));
      setMessagesCursor(page.nextCursor);
    } catch (error) {
      setMessagesError(
        error instanceof Error ? error.message : 'Could not load earlier direct messages.'
      );
    } finally {
      setLoadingEarlier(false);
    }
  }, [activeConversationId, baseUrl, currentUserId, loadingEarlier, messagesCursor]);

  const sendMessage = useCallback(
    async (content: string, idempotencyKey: string) => {
      setSending(true);
      setSubmitError(null);
      try {
        if (activeConversationId) {
          const response = await authenticatedFetch(
            `${baseUrl}/${encodeURIComponent(activeConversationId)}/messages`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ content, idempotencyKey }),
            },
            currentUserId
          );
          const result = await readApiData<SocialConversationMessageResult>(response);
          setMessages((current) => mergeMessages(current, [result.message]));
          void loadConversations({ silent: true });
          return;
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
                idempotencyKey,
              }),
            },
            currentUserId
          );
          const result = await readApiData<SocialConversationMessageResult>(response);
          setActiveConversationId(result.conversationId);
          setDraftRecipient(null);
          setMessages([result.message]);
          void loadConversations({ silent: true });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not send direct message.';
        setSubmitError(message);
        throw error;
      } finally {
        setSending(false);
      }
    },
    [activeConversationId, baseUrl, currentUserId, draftRecipient, loadConversations]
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
        if (activeConversationIdRef.current === conversationId) {
          setActiveConversationId(null);
          setDraftRecipient(null);
          setMessages([]);
          setMessagesCursor(null);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('statly:social-read', { detail: { leagueId } }));
        }
      } catch (error) {
        setListError(error instanceof Error ? error.message : 'Could not hide conversation.');
      } finally {
        setHidingConversationId(null);
      }
    },
    [baseUrl, currentUserId, leagueId]
  );

  const closeThread = useCallback(() => {
    setActiveConversationId(null);
    setDraftRecipient(null);
    setMessages([]);
    setMessagesCursor(null);
    setMessagesError(null);
    setSubmitError(null);
  }, []);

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
    sending,
    submitError,
    openingCoach,
    hidingConversationId,
    clearSubmitError: () => setSubmitError(null),
    refreshConversations: () => loadConversations(),
    openConversation,
    startConversationWithCoach,
    loadEarlierMessages,
    sendMessage,
    markRead,
    hideConversation,
    closeThread,
  };
}
