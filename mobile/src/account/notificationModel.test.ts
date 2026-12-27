import { readSwitches, withSwitch } from './notificationModel';

it('gives a coach who never saved any the server’s defaults', () => {
  const switches = readSwitches({ members: [{ userId: 'other' }, { userId: 'me' }] }, 'me');
  expect(switches?.league.tradePush).toBe(true);
  expect(switches?.social.boardPosts).toBe(false);
});

it('keeps what is stored and changes one switch', () => {
  const switches = readSwitches(
    {
      members: [
        {
          userId: 'me',
          notificationSettings: {
            tradePush: false,
            waiverPush: true,
            draftReminder: true,
            scoringAlerts: false,
            emailNotifications: false,
          },
        },
      ],
    },
    'me'
  )!;
  const next = withSwitch(switches, { group: 'league', key: 'waiverPush' }, false);
  expect(next.league).toEqual({
    tradePush: false,
    waiverPush: false,
    draftReminder: true,
    scoringAlerts: false,
    lineupReminder: true,
    emailNotifications: false,
  });
  expect(next.social).toBe(switches.social);
});

it('is null for someone with no team in the league', () => {
  expect(readSwitches({ members: [] }, 'me')).toBeNull();
});
