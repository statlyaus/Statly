import { describe, expect, it } from 'vitest';

import type { SocialMessage, SocialReactionChange } from '@/types/social';

import { applyReaction, keepReactions } from './socialReactions';

const message = (reactions?: SocialMessage['reactions']): SocialMessage => ({
  id: 'm-1',
  leagueId: 'league-1',
  seasonId: 'season-1',
  type: 'member',
  content: 'hi',
  author: null,
  createdAt: '2026-04-10T10:00:00.000Z',
  moderationStatus: 'active',
  isOwn: false,
  ...(reactions ? { reactions } : {}),
});
const cats = { memberId: 'cats', teamName: 'Cats' };
const dogs = { memberId: 'dogs', teamName: 'Dogs' };
const change = (over: Partial<SocialReactionChange> = {}): SocialReactionChange => ({
  messageId: 'm-1',
  emoji: '🔥',
  reacted: true,
  coach: cats,
  author: { userId: 'u' },
  ...over,
});

describe('applyReaction', () => {
  it('counts a coach once however often the same change arrives, in one fixed order', () => {
    let messages = applyReaction([message()], change());
    messages = applyReaction(messages, change());
    messages = applyReaction(messages, change({ coach: dogs, emoji: '👍' }));
    expect(messages[0].reactions).toEqual([
      { emoji: '👍', coaches: [dogs] },
      { emoji: '🔥', coaches: [cats] },
    ]);
  });

  it('drops an emoji nobody uses any more, and leaves other messages alone', () => {
    const start = [message([{ emoji: '🔥', coaches: [cats] }])];
    expect(applyReaction(start, change({ reacted: false }))[0].reactions).toEqual([]);
    expect(applyReaction(start, change({ messageId: 'other' }))[0]).toBe(start[0]);
  });
});

it('keeps reactions through an edit, which does not carry them', () => {
  const current = message([{ emoji: '🔥', coaches: [cats] }]);
  expect(keepReactions(message(), current).reactions).toEqual(current.reactions);
  expect(keepReactions(message([]), current).reactions).toEqual([]);
});
