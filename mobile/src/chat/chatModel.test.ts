import type { InfiniteData } from '@tanstack/react-query';

import type { SocialMessage } from '@/types/social';

import {
  chatDay,
  chatWhen,
  completeMention,
  conversationsWithoutCoach,
  lastMessageLine,
  mentionChoices,
  messageLines,
  postingBlock,
  textParts,
  withMessage,
  withoutCoach,
} from './chatModel';
import type { ChatConversationList, ChatMessagePage } from './chatTypes';

const ZONE = 'Australia/Melbourne';
const NOW = new Date('2026-05-10T10:00:00Z');

const author = (memberId: string) => ({
  userId: `user-${memberId}`,
  memberId,
  displayName: memberId,
  teamName: `Team ${memberId}`,
});
const message = (id: string, from: string, createdAt: string, more: Partial<SocialMessage> = {}) =>
  ({
    id,
    author: author(from),
    content: id,
    createdAt,
    isOwn: from === 'me',
    moderationStatus: 'active',
    ...more,
  }) as SocialMessage;
const pages = (...items: SocialMessage[][]): InfiniteData<ChatMessagePage> => ({
  pages: items.map((page) => ({ items: page, nextCursor: null })),
  pageParams: items.map(() => null),
});

it('asks for the rules before it blames a mute', () => {
  expect(postingBlock({ canPublish: false, standardsAccepted: false })).toBe('standards');
  expect(postingBlock({ canPublish: false, standardsAccepted: true })).toBe('muted');
  expect(postingBlock({ canPublish: true, standardsAccepted: true })).toBeNull();
});

it('names days and times in the zone of the reader', () => {
  // 11 pm on the 9th in Melbourne is still the 9th in UTC, and 1 am on the 10th is too.
  expect(chatDay('2026-05-09T15:00:00Z', NOW, ZONE)).toBe('Today');
  expect(chatDay('2026-05-09T13:00:00Z', NOW, ZONE)).toBe('Saturday 9 May');
  expect(chatWhen('2026-05-09T13:00:00Z', NOW, ZONE)).toBe('9 May');
});

it('lists messages newest first, naming the coach once a run and the day once a day', () => {
  const lines = messageLines(
    pages(
      [message('c', 'a', '2026-05-10T02:01:00Z'), message('d', 'b', '2026-05-10T02:02:00Z')],
      [message('a', 'a', '2026-05-09T02:00:00Z'), message('b', 'a', '2026-05-10T02:00:00Z')]
    ),
    NOW,
    ZONE
  );
  expect(lines.map((line) => [line.message.id, line.day, line.startsRun])).toEqual([
    ['d', null, true],
    ['c', null, false],
    ['b', 'Today', true],
    ['a', 'Saturday 9 May', true],
  ]);
});

it('adds a sent message once, even when a reload brought it first', () => {
  const sent = message('new', 'me', '2026-05-10T03:00:00Z');
  const added = withMessage(pages([message('old', 'a', '2026-05-10T02:00:00Z')]), sent);
  expect(added?.pages[0].items.map((item) => item.id)).toEqual(['old', 'new']);
  expect(withMessage(added, sent)).toBe(added);
});

it('opens web links without the punctuation after them', () => {
  expect(textParts('See (https://statly.com.au/help). Then javascript:alert(1)')).toEqual([
    { kind: 'text', text: 'See (' },
    { kind: 'link', text: 'https://statly.com.au/help', url: 'https://statly.com.au/help' },
    { kind: 'text', text: '). Then javascript:alert(1)' },
  ]);
});

it('says who spoke last, and what they shared when there are no words', () => {
  const at = '2026-05-10T02:00:00Z';
  expect(lastMessageLine(null, 'dm')).toBe('No messages yet');
  expect(lastMessageLine(message('Hi', 'a', at), 'league')).toBe('Team a: Hi');
  expect(lastMessageLine(message('Hi', 'a', at), 'dm')).toBe('Hi');
  expect(lastMessageLine(message('Hi', 'me', at, { content: '' }), 'dm')).toBe('You: GIF');
});

it('finishes the team name being typed after an @', () => {
  const members = [
    { memberId: '1', teamName: 'Rival Rovers' },
    { memberId: '2', teamName: 'Dev Tester FC' },
  ];
  expect(mentionChoices('Good call @riv', members)).toEqual([members[0]]);
  expect(mentionChoices('mail me@riv', members)).toEqual([]);
  expect(completeMention('Good call @riv', 'Rival Rovers')).toBe('Good call @Rival Rovers ');
});

describe('blocking a coach', () => {
  const at = '2026-05-10T02:00:00Z';

  it('takes their messages, replies and own post out of loaded pages', () => {
    const chat = pages([message('1', 'a', at), message('2', 'b', at)]);
    expect(withoutCoach(chat, 'a').pages[0].items.map((item) => item.id)).toEqual(['2']);
    const thread = {
      pages: [
        {
          post: { author: author('a') },
          replies: { items: [message('3', 'a', at), message('4', 'b', at)], nextCursor: null },
        },
      ],
    };
    const [page] = withoutCoach(thread, 'a').pages;
    expect(page.post).toBeUndefined();
    expect(page.replies.items.map((item) => item.id)).toEqual(['4']);
    expect(withoutCoach({ unread: 1 }, 'a')).toEqual({ unread: 1 });
  });

  it('drops their conversation and their words under league chat', () => {
    const list = {
      conversations: [
        { kind: 'league', id: 'l', lastMessage: message('1', 'a', at), unread: 0 },
        { kind: 'dm', id: 'd', otherCoach: author('a'), lastMessage: null, unread: 0 },
      ],
    } as unknown as ChatConversationList;
    expect(conversationsWithoutCoach(list, 'a')?.conversations).toEqual([
      { kind: 'league', id: 'l', lastMessage: null, unread: 0 },
    ]);
  });
});
