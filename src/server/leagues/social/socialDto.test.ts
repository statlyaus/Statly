import { describe, expect, it } from 'vitest';

import { directConversationKey } from './socialConversations';
import { toConversationCoach, toSocialAuthor } from './socialDto';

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
