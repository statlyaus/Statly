import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';

import type { SocialMessage } from '@/types/social';

/** How many earlier pages a link reads back through before it leaves the rest to the reader. */
const MAX_LINKED_MESSAGE_PAGES = 10;

type Search = { id: string; outcome: 'searching' | 'found' | 'gone' | 'too-far' | 'failed' };

const NOTICE: Record<Search['outcome'], string> = {
  searching: 'Finding the message…',
  found: '',
  gone: 'That message is no longer in this chat.',
  'too-far': 'That message is further back. Load earlier messages to reach it.',
  failed: 'Earlier messages did not load, so that message could not be found.',
};

/**
 * Follows a link to one chat message: loads earlier pages until it is on screen, then scrolls to it
 * and focuses it. `notice` says what is happening while it is not there.
 */
export function useLinkedMessage({
  messageId,
  messages,
  ready,
  hasEarlier,
  loadingEarlier,
  earlierError,
  loadEarlier,
}: {
  messageId?: string;
  messages: readonly SocialMessage[];
  /** The newest page has loaded. */
  ready: boolean;
  hasEarlier: boolean;
  loadingEarlier: boolean;
  earlierError?: string | null;
  loadEarlier: () => void;
}): { messageRef: RefObject<HTMLElement | null>; notice: string } {
  const messageRef = useRef<HTMLElement>(null);
  const pagesRef = useRef(0);
  const [search, setSearch] = useState<Search | null>(null);
  const requestEarlier = useEffectEvent(loadEarlier);

  const current: Search | null = messageId
    ? search?.id === messageId
      ? search
      : { id: messageId, outcome: 'searching' }
    : null;
  const outcome = current?.outcome;
  const loaded = messages.some((message) => message.id === messageId);

  useEffect(() => {
    pagesRef.current = 0;
  }, [messageId]);

  useEffect(() => {
    if (!messageId || !outcome || outcome === 'found') return;
    const settle = (next: Search['outcome']) => setSearch({ id: messageId, outcome: next });
    if (loaded) {
      messageRef.current?.focus();
      settle('found');
      return;
    }
    if (outcome !== 'searching' || !ready || loadingEarlier) return;
    if (earlierError) settle('failed');
    else if (!hasEarlier) settle('gone');
    else if (pagesRef.current >= MAX_LINKED_MESSAGE_PAGES) settle('too-far');
    else {
      pagesRef.current += 1;
      requestEarlier();
    }
  }, [
    earlierError,
    hasEarlier,
    loaded,
    loadingEarlier,
    messageId,
    outcome,
    ready,
    messages.length,
  ]);

  return { messageRef, notice: outcome ? NOTICE[outcome] : '' };
}
