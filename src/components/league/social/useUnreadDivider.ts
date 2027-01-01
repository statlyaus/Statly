import { useState } from 'react';

import type { SocialMessage } from '@/types/social';

function firstUnreadId(messages: SocialMessage[], unread: number): string | null {
  // The server counts only what others wrote.
  const received = messages.filter((message) => !message.isOwn);
  return unread > 0 && received.length >= unread ? received[received.length - unread].id : null;
}

/**
 * The first message the coach had not read when they opened this conversation, for the "New messages"
 * line. Reading clears the unread count at once, so the line is set when `visit` changes and stays
 * until the next one. `visit` names the conversation on screen, once loaded; null when none is.
 */
export function useUnreadDivider(
  visit: string | null,
  messages: SocialMessage[],
  unread: number
): string | null {
  const [line, setLine] = useState<{ visit: string; messageId: string | null } | null>(null);
  if ((line?.visit ?? null) !== visit) {
    setLine(visit === null ? null : { visit, messageId: firstUnreadId(messages, unread) });
  }
  return line?.messageId ?? null;
}
