import type { InfiniteData } from '@tanstack/react-query';

import { FORMER_MEMBER_MENTION, MENTION_TOKEN_PATTERN, mentionsToText } from '@/lib/socialMentions';
import type {
  SocialAuthor,
  SocialDiscussionContext,
  SocialMention,
  SocialMessage,
  SocialReportReason,
} from '@/types/social';

import type { ChatConversationList, ChatMessagePage, ChatSummary } from './chatTypes';

export const REPORT_REASONS: { reason: SocialReportReason; label: string }[] = [
  { reason: 'harassment', label: 'Harassment or bullying' },
  { reason: 'hate', label: 'Hateful content' },
  { reason: 'threats', label: 'Threats or violence' },
  { reason: 'spam', label: 'Spam' },
  { reason: 'unsafe-link', label: 'Unsafe link' },
  { reason: 'other', label: 'Something else' },
];

export type PostingBlock = 'standards' | 'muted' | null;

/** Why the coach cannot write anywhere in this league's chat, as the server sees it. */
export function postingBlock(
  summary: Pick<ChatSummary, 'canPublish' | 'standardsAccepted'>
): PostingBlock {
  if (!summary.standardsAccepted) return 'standards';
  return summary.canPublish ? null : 'muted';
}

export const teamNameOf = (author: SocialAuthor | null): string =>
  author?.teamName ?? 'Former team';

export const isRemoved = (item: { moderationStatus: string }): boolean =>
  item.moderationStatus === 'removed';

/** Chat times are when it happened for the reader, so they use the phone's own time zone. */
export function chatTime(value: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-AU', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(value));
}

export function chatDay(value: string, now: Date, timeZone?: string): string {
  const day = (date: Date, withYear: boolean) =>
    new Intl.DateTimeFormat('en-AU', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(withYear ? { year: 'numeric' as const } : {}),
      timeZone,
    })
      .format(date)
      .replace(',', '');
  const date = new Date(value);
  const full = day(date, true);
  if (full === day(now, true)) return 'Today';
  return date.getFullYear() === now.getFullYear() ? day(date, false) : full;
}

/** The time today, otherwise the date: how a list says when something last happened. */
export function chatWhen(value: string, now: Date, timeZone?: string): string {
  if (chatDay(value, now, timeZone) === 'Today') return chatTime(value, timeZone);
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone }).format(
    new Date(value)
  );
}

export interface MessageLine {
  message: SocialMessage;
  /** Printed above the first message of each day. */
  day: string | null;
  /** The first of a run by one coach, which carries their name and the time. */
  startsRun: boolean;
}

const RUN_MS = 5 * 60 * 1000;

/** Newest first, as an inverted list wants them. */
export function messageLines(
  data: InfiniteData<ChatMessagePage> | undefined,
  now: Date,
  timeZone?: string
): MessageLine[] {
  const messages = data?.pages.flatMap((page) => [...page.items].reverse()) ?? [];
  return messages.map((message, index) => {
    const before = messages[index + 1];
    const day = chatDay(message.createdAt, now, timeZone);
    const newDay = !before || chatDay(before.createdAt, now, timeZone) !== day;
    return {
      message,
      day: newDay ? day : null,
      startsRun:
        newDay ||
        before.author?.userId !== message.author?.userId ||
        Date.parse(message.createdAt) - Date.parse(before.createdAt) > RUN_MS,
    };
  });
}

/** Shows a sent message before the next reload brings it. */
export function withMessage(
  data: InfiniteData<ChatMessagePage> | undefined,
  message: SocialMessage
): InfiniteData<ChatMessagePage> | undefined {
  if (!data?.pages[0]) return data;
  if (data.pages.some((page) => page.items.some((item) => item.id === message.id))) return data;
  const [newest, ...earlier] = data.pages;
  return { ...data, pages: [{ ...newest, items: [...newest.items, message] }, ...earlier] };
}

type TextPart =
  { kind: 'text' | 'mention'; text: string } | { kind: 'link'; text: string; url: string };

const LINK = /https?:\/\/[^\s<]+/gi;

/** Splits what a coach typed into words, mentions and web links. */
export function textParts(content: string, mentions?: readonly SocialMention[]): TextPart[] {
  const names = new Map(mentions?.map((mention) => [mention.memberId, mention.teamName]));
  const parts: TextPart[] = [];
  let from = 0;
  const token = new RegExp(`${LINK.source}|${MENTION_TOKEN_PATTERN.source}`, 'gi');
  for (const match of content.matchAll(token)) {
    const memberId = match[1];
    if (memberId !== undefined && !mentions) continue;
    // A full stop or bracket after a link belongs to the sentence.
    const text = memberId === undefined ? match[0].replace(/[.,;:!?)\]'"]+$/, '') : match[0];
    if (match.index > from) parts.push({ kind: 'text', text: content.slice(from, match.index) });
    if (memberId === undefined) parts.push({ kind: 'link', text, url: text });
    else {
      const name = names.get(memberId);
      parts.push({ kind: 'mention', text: name ? `@${name}` : FORMER_MEMBER_MENTION });
    }
    from = match.index + text.length;
  }
  if (from < content.length) parts.push({ kind: 'text', text: content.slice(from) });
  return parts;
}

export const plainText = (message: Pick<SocialMessage, 'content' | 'mentions'>): string =>
  message.mentions ? mentionsToText(message.content, message.mentions) : message.content;

const EXCERPT = 80;

export function lastMessageLine(message: SocialMessage | null, kind: 'league' | 'dm'): string {
  if (!message) return 'No messages yet';
  const words = message.content
    ? plainText(message).replace(/\s+/g, ' ')
    : (message.context?.title ?? 'GIF');
  const short = words.length > EXCERPT ? `${words.slice(0, EXCERPT - 1).trimEnd()}…` : words;
  if (message.isOwn) return `You: ${short}`;
  return kind === 'league' ? `${teamNameOf(message.author)}: ${short}` : short;
}

/** The team names that finish the `@` the coach is typing. */
export function mentionChoices(draft: string, members: readonly SocialMention[]): SocialMention[] {
  const typed = /(?:^|\s)@([^@\n]{0,40})$/.exec(draft)?.[1]?.toLowerCase();
  if (typed === undefined) return [];
  return members
    .filter(({ teamName }) => {
      const name = teamName.toLowerCase();
      return name.startsWith(typed) && name !== typed;
    })
    .slice(0, 4);
}

export const completeMention = (draft: string, teamName: string): string =>
  draft.replace(/@[^@\n]*$/, `@${teamName} `);

/** Where a shared trade or player opens in the app. */
export function contextHref(context: SocialDiscussionContext) {
  if (context.type === 'trade') {
    return { pathname: '/trades/[tradeId]', params: { tradeId: context.id } } as const;
  }
  if (context.type === 'player') {
    return { pathname: '/player/[id]', params: { id: context.id } } as const;
  }
  return null;
}

type ContentPage = {
  post?: { author: SocialAuthor | null };
  items?: { author: SocialAuthor | null }[];
  replies?: { items: { author: SocialAuthor | null }[] };
};

/** Takes one coach's writing out of any loaded pages of messages, posts or replies. */
export function withoutCoach<T>(data: T, memberId: string): T {
  const infinite = data as { pages?: ContentPage[] } | undefined;
  if (!Array.isArray(infinite?.pages)) return data;
  const keep = (item: { author: SocialAuthor | null }) => item.author?.memberId !== memberId;
  return {
    ...infinite,
    pages: infinite.pages.map((page) => ({
      ...page,
      ...(page.post && !keep(page.post) ? { post: undefined } : {}),
      ...(page.items ? { items: page.items.filter(keep) } : {}),
      ...(page.replies
        ? { replies: { ...page.replies, items: page.replies.items.filter(keep) } }
        : {}),
    })),
  } as T;
}

/** The same for the conversation list: their DM goes, and their words under league chat. */
export function conversationsWithoutCoach(
  data: ChatConversationList | undefined,
  memberId: string
): ChatConversationList | undefined {
  return (
    data && {
      ...data,
      conversations: data.conversations
        .filter((item) => item.kind === 'league' || item.otherCoach.memberId !== memberId)
        .map((item) =>
          item.lastMessage?.author?.memberId === memberId ? { ...item, lastMessage: null } : item
        ),
    }
  );
}
