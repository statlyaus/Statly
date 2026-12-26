import { finalsWords, groupByPosition, ladderStatus, roleWord, spokenTeam } from './ladderModel';
import type { LadderTeam } from './ladderTypes';

const team: LadderTeam = {
  memberId: 'm1',
  teamName: 'Mine',
  teamLogoUrl: null,
  rank: 3,
  wins: 2,
  losses: 1,
  draws: 0,
  categoryWins: 14,
  categoryLosses: 9,
  categoryDraws: 4,
  movement: 1,
  winPct: 0.667,
  gamesBack: 1,
  streak: { result: 'W', count: 2 },
  finals: { chance: 0.624, status: null },
};

it('spells a ladder row out', () => {
  expect(spokenTeam(team, true, false)).toBe(
    '3rd, Mine, your team. 2 won, 1 lost, 0 drawn. 14 categories won, 9 lost. Won last 2. 62% for finals'
  );
  expect(spokenTeam(team, false, true)).not.toMatch(/categories/);
});

it('never rounds an open finals chance to certain', () => {
  expect(finalsWords({ chance: 0.999, status: null })).toBe('Over 99% for finals');
  expect(finalsWords({ chance: 0.001, status: null })).toBe('Under 1% for finals');
  expect(finalsWords({ chance: 1, status: 'CLINCHED' })).toBe('Into finals');
  expect(finalsWords({ chance: 0, status: 'OUT' })).toBe('Out of finals');
});

it('says which rounds the ladder counts', () => {
  const data = { teams: [], finalsTeams: 4, viewerMemberId: null };
  expect(ladderStatus({ ...data, completedRounds: [], liveRound: null })).toBe(
    'No rounds finished yet'
  );
  expect(ladderStatus({ ...data, completedRounds: [1, 2], liveRound: 3 })).toBe(
    'After Round 2. Round 3 is live and not counted yet'
  );
});

it('groups a squad by first listed position and loses nobody', () => {
  const player = (id: string, position: string) => ({ id, name: id, club: 'Geelong', position });
  const groups = groupByPosition([
    player('f', 'FWD/MID'),
    player('r', 'RUCK'),
    player('d', 'DEF'),
    player('x', ''),
  ]);
  expect(groups.map((group) => [group.title, group.players.map((entry) => entry.id)])).toEqual([
    ['Defenders', ['d']],
    ['Rucks', ['r']],
    ['Forwards', ['f']],
    ['No position listed', ['x']],
  ]);
});

it('names only the people who run the league', () => {
  expect([roleWord('owner'), roleWord('admin'), roleWord('member')]).toEqual([
    'Commissioner',
    'Co-commissioner',
    null,
  ]);
});
