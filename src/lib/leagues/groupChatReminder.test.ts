import { describe, expect, it } from 'vitest';

import { buildDraftReminder, buildLineupLockReminder } from './groupChatReminder';

const league = { id: 'league-1', name: 'Review League', timeZone: 'Australia/Perth' };
const at = new Date('2027-03-25T08:00:00.000Z');
/** Node builds differ on the space before am and pm. */
const plain = (message: string) => message.replace(/\u202f/g, ' ');

describe('group chat reminders', () => {
  it('gives the draft day and time in the league timezone, with the way in', () => {
    expect(plain(buildDraftReminder(league, at))).toBe(
      [
        'Review League drafts on Thursday 25 March at 4:00 pm AWST.',
        'Queue the players you want before then. If your clock runs out, Statly picks from your queue first.',
        'Draft room: https://fantasy.statly.com.au/leagues/league-1?tab=draft',
      ].join('\n')
    );
  });

  it('says when a whole round locks', () => {
    expect(plain(buildLineupLockReminder(league, { round: 3, at, wholeRound: true }))).toBe(
      [
        'Review League: Round 3 lineups lock on Thursday 25 March at 4:00 pm AWST.',
        'Set your lineup: https://fantasy.statly.com.au/leagues/league-1?tab=lineup',
      ].join('\n')
    );
  });

  it('never claims one lock time when players lock one by one', () => {
    const message = plain(buildLineupLockReminder(league, { round: 3, at, wholeRound: false }));
    expect(message).toContain(
      'Round 3 starts on Thursday 25 March at 4:00 pm AWST. Each player locks when their game starts.'
    );
    expect(message).not.toContain('lineups lock');
  });

  it.each([undefined, 'Not/AZone'])('labels the time as UTC for the timezone %s', (timeZone) => {
    expect(plain(buildDraftReminder({ ...league, timeZone }, at))).toContain('at 8:00 am UTC.');
  });
});
