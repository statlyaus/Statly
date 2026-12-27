import type { HomeLeague, HomeMatchup } from '~/api/types';

import { resultLine, statusLine, todos } from './homeModel';

const league: HomeLeague = {
  leagueId: 'l1',
  leagueName: 'Thursday Night Footy',
  teamName: 'Ruck Rovers',
  logoUrl: null,
  role: 'manager',
  memberCount: 8,
  maxTeams: 10,
  timeZone: 'Australia/Melbourne',
  status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
  record: null,
  matchup: null,
  lineup: null,
  ladder: null,
  tradeOffersAwaitingYou: { count: 0, earliestExpiresAt: null },
  pendingWaiverClaims: 0,
};
const matchup: HomeMatchup = {
  roundLabel: 'Round 4',
  status: 'live',
  startsAt: null,
  endsAt: null,
  yourCategoryWins: 5,
  opponentCategoryWins: 4,
  opponent: { teamName: 'Hard Ball Gets', logoUrl: null },
  categories: [],
};

it('says who leads, by how many categories', () => {
  expect(resultLine(matchup)).toBe('You lead by 1 category');
  expect(resultLine({ ...matchup, yourCategoryWins: 2 })).toBe('You trail by 2 categories');
  expect(resultLine({ ...matchup, status: 'final' })).toBe('You won by 1 category');
  expect(resultLine({ ...matchup, status: 'final', forfeit: 'home' })).toMatch(/lost by forfeit/);
  expect(resultLine({ ...matchup, opponent: null })).toBe('You have a bye');
  expect(resultLine({ ...matchup, scoreUnavailable: true })).toBe('Score didn’t load');
});

it('puts a live draft first, and lists nothing when nothing waits', () => {
  expect(todos(league)).toEqual([]);
  const busy = todos({
    ...league,
    status: { kind: 'draft_live', draftId: 'd1', currentPick: 3, totalPicks: 40 },
    lineup: { roundLabel: 'Round 5', filled: 17, required: 18, locksAt: null },
    tradeOffersAwaitingYou: { count: 2, earliestExpiresAt: null },
    pendingWaiverClaims: 1,
  });
  expect(busy.map((todo) => todo.title)).toEqual([
    'Your draft is live',
    'Answer 2 trade offers',
    'Fill 1 empty spot for Round 5',
    '1 waiver claim waiting',
  ]);
});

it('says when a draft is late instead of naming a time that has passed as coming', () => {
  const draft = {
    ...league,
    status: {
      kind: 'draft_scheduled' as const,
      draftId: 'd1',
      startsAt: '2027-03-01T08:30:00.000Z',
    },
  };
  expect(statusLine(draft, new Date('2027-02-01'))).toMatch(/^Draft Mon, 1 Mar/);
  expect(statusLine(draft, new Date('2027-03-02'))).toMatch(/^Draft not started/);
});
