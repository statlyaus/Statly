'use client';

import { useEffect, useRef, useState } from 'react';

import { mentionsToText } from '@/lib/socialMentions';
import type { SocialMessage } from '@/types/social';

/** Reads out what arrives at the end of the open conversation, and nothing else that changes. */
export default function ChatAnnouncer({
  messages,
  active,
}: {
  messages: SocialMessage[];
  active: boolean;
}): React.JSX.Element {
  const [announcement, setAnnouncement] = useState({ count: 0, text: '' });
  const previousRef = useRef<SocialMessage | null>(null);

  useEffect(() => {
    const previous = previousRef.current;
    const last = messages.at(-1) ?? null;
    previousRef.current = last;
    if (!active || !previous || !last || last.createdAt <= previous.createdAt) return;
    // Counted, so the same words twice are read out twice.
    const announce = (text: string) => setAnnouncement(({ count }) => ({ count: count + 1, text }));
    const received = messages.filter(
      (message) => !message.isOwn && message.createdAt > previous.createdAt
    );
    if (received.length > 1) {
      announce(`${received.length} new messages`);
    } else if (received.length === 1) {
      const [message] = received;
      const coach = message.author?.displayName || 'Former member';
      const words = mentionsToText(message.content, message.mentions ?? []);
      announce(`${coach}: ${words || 'sent a GIF'}`);
    } else {
      announce('Message sent.');
    }
  }, [active, messages]);

  return (
    <p aria-live="polite" className="sr-only">
      <span key={announcement.count}>{announcement.text}</span>
    </p>
  );
}
