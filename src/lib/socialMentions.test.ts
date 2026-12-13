import { describe, expect, it } from 'vitest';

import { mentionedMemberIds, mentionsToText, textToMentions } from './socialMentions';

describe('social mentions', () => {
  it('reads each mentioned member once, in order', () => {
    expect(mentionedMemberIds('<@b> hi <@a> and <@b> again, not <@> or <@a b>')).toEqual([
      'b',
      'a',
    ]);
  });

  it('shows mentions under team names, and anyone unknown as a former member', () => {
    expect(mentionsToText('<@a>, meet <@z>', [{ memberId: 'a', teamName: 'Cats' }])).toBe(
      '@Cats, meet @former member'
    );
  });

  it('turns picked names back into mentions, longest first, whole names only', () => {
    const picked = [
      { memberId: 'a', teamName: 'Hawks' },
      { memberId: 'b', teamName: 'Hawks Reserves' },
      { memberId: 'c', teamName: 'St. Kilda (A)' },
    ];
    expect(
      textToMentions('@Hawks Reserves and @Hawks, not @Hawksbury; @St. Kilda (A)!', picked)
    ).toBe('<@b> and <@a>, not @Hawksbury; <@c>!');
    expect(textToMentions('@Hawks', [])).toBe('@Hawks');
  });
});
