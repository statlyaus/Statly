import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { SocialDiscussionContext, SocialMessage } from '@/types/social';

import { sortMessages } from './socialApiData';
import {
  createSocialComposerAttemptKey,
  SOCIAL_COMPOSER_DRAFT_TTL_MS,
} from './socialComposerDraft';

/** A message the coach has sent that the server has not confirmed. */
export interface UnsentMessage {
  /** The idempotency key: trying again with it can never post the message twice. */
  key: string;
  content: string;
  context?: SocialDiscussionContext;
  createdAt: string;
  /**
   * Its confirmed copy is later than this: the newest message on screen when it was written. Empty
   * when none was known, so no copy can be told from an older message with the same words.
   */
  after: string;
  status: 'sending' | 'failed';
  error?: string;
  /** It failed without the server refusing it, so it may have been sent after all. */
  unconfirmed?: boolean;
}

type Send = (message: UnsentMessage) => Promise<SocialMessage | void>;
type Change = (messages: UnsentMessage[]) => UnsentMessage[];

/** A dropped connection reaches us in the browser's own words, which differ and say nothing. */
function failureReason(error: unknown): string {
  if (error instanceof TypeError) return 'Check your connection.';
  return error instanceof Error ? error.message : 'Message could not be sent.';
}

const UNCONFIRMED = 'This may not have been sent.';
const NONE: UnsentMessage[] = [];
const UNSENT_PREFIX = 'unsent:';
const unsentId = (message: UnsentMessage) => `${UNSENT_PREFIX}${message.key}`;
export const isUnsentId = (id: string) => id.startsWith(UNSENT_PREFIX);

/** Takes out a sent message. Its copy is spoken for, so the same words sent again need a later one. */
function withoutSent(
  messages: UnsentMessage[],
  sent: Pick<UnsentMessage, 'key' | 'content'>,
  copyCreatedAt: string
): UnsentMessage[] {
  return messages
    .filter(({ key }) => key !== sent.key)
    .map((message) =>
      message.content === sent.content && message.after < copyCreatedAt
        ? { ...message, after: copyCreatedAt }
        : message
    );
}

/**
 * The messages whose confirmed copy is already on screen, by key, with when the server took it. A live
 * event or a poll can bring the copy before the answer, or after the answer was lost. Only the one
 * being sent can have such a copy, or one that may have been sent, and each copy counts once.
 */
function copiesOnScreen(unsent: UnsentMessage[], messages: SocialMessage[]): Map<string, string> {
  const copies = new Map<string, string>();
  const used = new Set<string>();
  const beingSent = unsent.find((message) => message.status === 'sending');
  for (const message of unsent) {
    if (!message.after || (message !== beingSent && !message.unconfirmed)) continue;
    const copy = messages.find(
      (sent) =>
        sent.isOwn &&
        sent.content === message.content &&
        sent.createdAt > message.after &&
        !used.has(sent.id)
    );
    if (!copy) continue;
    used.add(copy.id);
    copies.set(message.key, copy.createdAt);
  }
  return copies;
}

function readStored(storageKey: string | undefined): UnsentMessage[] {
  if (!storageKey || typeof window === 'undefined') return [];
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
    if (!Array.isArray(stored)) return [];
    const oldest = new Date(Date.now() - SOCIAL_COMPOSER_DRAFT_TTL_MS).toISOString();
    return (stored as UnsentMessage[]).filter(
      (message) =>
        typeof message?.key === 'string' &&
        typeof message.content === 'string' &&
        typeof message.createdAt === 'string' &&
        message.createdAt > oldest
    );
  } catch {
    return [];
  }
}

function writeStored(storageKey: string | undefined, messages: UnsentMessage[]): void {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    if (messages.length === 0) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, JSON.stringify(messages));
  } catch {
    // Keeping them across a reload is best effort: full or blocked storage must not stop sending.
  }
}

/**
 * The messages of one conversation that are on their way. Each shows at once and they go in the order
 * they were written. One that fails stays, with its reason, until the coach tries again or discards
 * it, and survives a reload. `storageKey` names the conversation, so a message still sending when the
 * coach opens another thread never shows there.
 */
export function useUnsentMessages({
  storageKey,
  messages,
  send,
}: {
  storageKey?: string;
  messages: SocialMessage[];
  /** Sends to the conversation on screen now; a message keeps the one it was written in. */
  send: Send;
}) {
  const conversation = storageKey ?? '';
  const [byConversation, setByConversation] = useState<Record<string, UnsentMessage[]>>({});
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const change = useCallback(
    (apply: Change) => {
      // The stored list is changed, not replaced: this panel may have been closed and opened since.
      writeStored(storageKey, apply(readStored(storageKey)));
      setByConversation((current) => ({
        ...current,
        [conversation]: apply(current[conversation] ?? []),
      }));
    },
    [conversation, storageKey]
  );

  useEffect(() => {
    setByConversation((current) =>
      current[conversation]
        ? current
        : {
            ...current,
            // Left over from an earlier visit: nobody is waiting for its answer any more.
            [conversation]: readStored(storageKey).map((message) => ({
              ...message,
              status: 'failed',
              error: message.error ?? UNCONFIRMED,
              unconfirmed: message.unconfirmed ?? message.status === 'sending',
            })),
          }
    );
  }, [conversation, storageKey]);

  const all = byConversation[conversation] ?? NONE;
  const copies = useMemo(() => copiesOnScreen(all, messages), [all, messages]);
  const unsent = useMemo(() => all.filter(({ key }) => !copies.has(key)), [all, copies]);

  // One still sending is only hidden: its own answer decides, so a failure brings it back.
  useEffect(() => {
    const delivered = all.filter(({ key, status }) => status === 'failed' && copies.has(key));
    if (delivered.length === 0) return;
    change((current) =>
      delivered.reduce(
        (left, message) => withoutSent(left, message, copies.get(message.key) ?? ''),
        current
      )
    );
  }, [all, change, copies]);

  function deliver(message: UnsentMessage): void {
    queueRef.current = queueRef.current.then(async () => {
      try {
        const sent = await send(message);
        change((current) => withoutSent(current, message, sent?.createdAt ?? ''));
      } catch (error) {
        const reason = failureReason(error);
        change((current) =>
          current.map((item) =>
            item.key === message.key
              ? {
                  ...item,
                  status: 'failed',
                  error: reason,
                  unconfirmed: error instanceof TypeError,
                }
              : item
          )
        );
      }
    });
  }

  function add(content: string, key: string, context?: SocialDiscussionContext): void {
    const message: UnsentMessage = {
      key,
      content,
      ...(context ? { context } : {}),
      createdAt: new Date().toISOString(),
      after: messages.at(-1)?.createdAt ?? '',
      status: 'sending',
    };
    change((current) => [...current.filter((item) => item.key !== key), message]);
    deliver(message);
  }

  /** Tries again; with other words it is a new message, so it takes a new key. */
  function retry(message: UnsentMessage, content = message.content): void {
    const next: UnsentMessage = {
      ...message,
      ...(content === message.content
        ? {}
        : {
            content,
            key: createSocialComposerAttemptKey('chat'),
            after: messages.at(-1)?.createdAt ?? '',
          }),
      status: 'sending',
      error: undefined,
      unconfirmed: undefined,
    };
    change((current) => current.map((item) => (item.key === message.key ? next : item)));
    deliver(next);
  }

  function discard(message: UnsentMessage): void {
    change((current) => current.filter(({ key }) => key !== message.key));
  }

  // What the list shows: a failed message in its place, the ones still sending last.
  const timeline = useMemo(() => {
    if (unsent.length === 0) return messages;
    const author = messages.filter((message) => message.isOwn).at(-1)?.author ?? null;
    const show = (message: UnsentMessage): SocialMessage => ({
      id: unsentId(message),
      leagueId: messages[0]?.leagueId ?? '',
      seasonId: messages[0]?.seasonId ?? '',
      type: 'member',
      content: message.content,
      author,
      createdAt: message.createdAt,
      moderationStatus: 'active',
      isOwn: true,
    });
    return [
      ...sortMessages([
        ...messages,
        ...unsent.filter((message) => message.status === 'failed').map(show),
      ]),
      ...unsent.filter((message) => message.status === 'sending').map(show),
    ];
  }, [messages, unsent]);

  return {
    timeline,
    unsentById: new Map(unsent.map((message) => [unsentId(message), message])),
    add,
    retry,
    discard,
  };
}
