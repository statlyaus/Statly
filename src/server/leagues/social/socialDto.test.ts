import { describe, expect, it } from 'vitest';

import { directConversationKey } from './socialConversations';
import { toConversationCoach } from './socialDto';

const coach = (isActive: boolean) => ({
  id: 'member-ben',
  userId: 'user-ben',
  teamName: 'Ben’s team',
  teamLogoUrl: null,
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
