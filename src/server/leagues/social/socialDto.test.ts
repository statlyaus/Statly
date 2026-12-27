import { describe, expect, it, vi } from 'vitest';

import { directConversationKey } from './socialConversations';
import {
  loadMentionNames,
  toConversationCoach,
  toSocialAuthor,
  toSocialMessage,
} from './socialDto';

const coach = (isActive: boolean) => ({
  id: 'member-ben',
  userId: 'user-ben',
  teamName: 'Ben’s team',
  teamLogoUrl: null,
  teamLogoPositionX: null,
  teamLogoPositionY: null,
  teamLogoZoom: null,
  isActive,
  user: { displayName: 'Ben' },
});

describe('toConversationCoach', () => {
  it('names an active coach and their team', () => {
    expect(toConversationCoach(coach(true), 'user-ben')).toEqual({
      otherCoach: {
        userId: 'user-ben',
        memberId: 'member-ben',
        teamId: 'member-ben',
        displayName: 'Ben',
        teamName: 'Ben’s team',
      },
      isFormerMember: false,
    });
  });

  it('shows a coach who has left the league as a former member', () => {
    expect(toConversationCoach(coach(false), 'user-ben')).toMatchObject({
      otherCoach: { displayName: 'Former member' },
      isFormerMember: true,
    });
  });

  it('shows a missing coach as a former member too', () => {
    expect(toConversationCoach(undefined, undefined)).toEqual({
      otherCoach: { userId: '', displayName: 'Former member', teamName: 'Former team' },
      isFormerMember: true,
    });
  });
});

describe('directConversationKey', () => {
  it('is the same whichever coach starts the DM', () => {
    expect(directConversationKey('member-b', 'member-a')).toBe('dm:member-a:member-b');
    expect(directConversationKey('member-a', 'member-b')).toBe('dm:member-a:member-b');
  });
});

describe('league chat mentions', () => {
  const record = (content: string, removed = false) => ({
    id: 'message-1',
    leagueId: 'league-1',
    seasonId: 'season-1',
    authorUserId: 'user-ben',
    authorMemberId: 'member-ben',
    type: 'MEMBER' as const,
    content,
    contextJson: null,
    giphyId: null,
    relatedEntityType: null,
    relatedEntityId: null,
    moderationStatus: removed ? ('REMOVED' as const) : ('ACTIVE' as const),
    editedAt: null,
    deletedAt: removed ? new Date('2026-12-13T00:00:00Z') : null,
    createdAt: new Date('2026-12-12T00:00:00Z'),
    updatedAt: new Date('2026-12-12T00:00:00Z'),
    conversationId: null,
    replyToMessageId: null,
    authorMember: coach(true),
  });

  it('looks up only active members, once, and only when something is mentioned', async () => {
    const findMany = vi.fn().mockResolvedValue([
      { id: 'member-a', teamName: 'Cats', isActive: true, status: 'ACTIVE' },
      { id: 'member-b', teamName: 'Gone', isActive: true, status: 'REMOVED' },
    ]);
    const client = { leagueMember: { findMany } };

    const names = await loadMentionNames(client as never, 'league-1', [
      'hi <@member-a>',
      '<@member-b> and <@member-a>',
    ]);
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany.mock.calls[0][0].where).toEqual({
      leagueId: 'league-1',
      id: { in: ['member-a', 'member-b'] },
      isActive: true,
    });
    expect([...names]).toEqual([['member-a', 'Cats']]);

    await loadMentionNames(client as never, 'league-1', ['no mentions']);
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('carries the resolved mentions, none without names or once removed', () => {
    const names = new Map([['member-a', 'Cats']]);
    expect(toSocialMessage(record('<@member-a> <@member-x>'), 'user-ben', names).mentions).toEqual([
      { memberId: 'member-a', teamName: 'Cats' },
    ]);
    expect(toSocialMessage(record('<@member-a>'), 'user-ben').mentions).toEqual([]);
    expect(toSocialMessage(record('<@member-a>', true), 'user-ben', names).mentions).toEqual([]);
  });
});

describe('toSocialAuthor', () => {
  it('frames a coach’s team symbol avatar the way they set it in team settings', () => {
    const author = toSocialAuthor({
      ...coach(true),
      teamLogoUrl: 'https://cdn.example.com/ben.png',
      teamLogoPositionX: 70,
      teamLogoPositionY: 30,
      teamLogoZoom: 2,
    });

    expect(author).toMatchObject({
      avatarUrl: 'https://cdn.example.com/ben.png',
      avatarFraming: { positionX: 70, positionY: 30, zoom: 2 },
    });
    expect(
      toSocialAuthor({ ...coach(true), teamLogoUrl: 'https://cdn.example.com/ben.png' })
    ).not.toHaveProperty('avatarFraming');
  });
});
