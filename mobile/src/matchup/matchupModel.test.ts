import {
  bracketName,
  categoryLines,
  gameLine,
  resultLine,
  roundStats,
  roundUnderWay,
  sided,
} from './matchupModel';
import type { MatchupAnswer, MatchupCard, MatchupTeam } from './matchupTypes';

const team = (teamName: string): MatchupTeam => ({
  id: teamName,
  teamName,
  teamLogoUrl: null,
  players: [],
});

const card = (over: Partial<MatchupCard> = {}): MatchupCard => ({
  id: 'm1',
  round: 4,
  status: 'FINAL',
  startsAt: null,
  endsAt: null,
  homeMember: team('Theirs'),
  awayMember: team('Mine'),
  byeMember: null,
  homeCategoryWins: 5,
  awayCategoryWins: 3,
  drawnCategories: 1,
  categoryRows: [
    {
      category: 'goals',
      label: 'Goals',
      shortLabel: 'G',
      homeValue: 9,
      awayValue: 12,
      direction: 'HIGH_WINS',
      winner: 'away',
    },
    {
      category: 'clangers',
      label: 'Clangers',
      shortLabel: 'CLG',
      homeValue: 20,
      awayValue: 20,
      direction: 'LOW_WINS',
      winner: 'draw',
    },
  ],
  ...over,
});

const view = (over: Partial<MatchupCard> = {}, isViewer = true) =>
  sided(card(over), isViewer, 'Mine')!;

it('puts your team on the left with its own score', () => {
  expect(view()).toMatchObject({ left: 'away', leftWins: 3, rightWins: 5, yours: true });
  expect(view({}, false)).toMatchObject({ left: 'home', leftWins: 5, yours: false });
  expect(sided(card({ awayMember: null }), true, 'Mine')).toBeNull();
});

it.each([
  [{}, true, 'You lost by 2 categories, 1 drawn'],
  [{}, false, 'Theirs won by 2 categories, 1 drawn'],
  [{ status: 'LIVE', awayCategoryWins: 6 }, true, 'You lead by 1 category, 1 drawn'],
  [{ status: 'LIVE', awayCategoryWins: 5, drawnCategories: 0 }, true, 'Level'],
  [{ awayCategoryWins: 5, drawnCategories: 0 }, true, 'Drawn'],
  [{ status: 'SCHEDULED' }, true, 'Not started'],
  [{ forfeit: 'home' }, false, 'Mine won by forfeit'],
  [{ forfeit: 'both' }, false, 'Both teams lost by forfeit'],
] as const)('says who leads: %j', (over, isViewer, words) => {
  expect(resultLine(view(over, isViewer))).toBe(words);
});

it('shows each category from the left-hand side', () => {
  const [goals, clangers] = categoryLines(view());
  expect(goals).toMatchObject({
    leftValue: '12',
    rightValue: '9',
    leftResult: 'won',
    rightResult: 'lost',
  });
  expect(clangers).toMatchObject({ leftResult: 'drawn', note: 'Lower wins' });
});

it('claims no result before a game starts, and no draw in a double forfeit', () => {
  expect(categoryLines(view({ status: 'SCHEDULED' }))[0]).toMatchObject({
    leftValue: '–',
    leftResult: 'pending',
  });
  expect(categoryLines(view({ forfeit: 'both' }))[1]).toMatchObject({
    leftResult: 'lost',
    rightResult: 'lost',
  });
});

it('keeps asking for scores only while the round can still move', () => {
  const now = new Date('2030-01-10T09:00:00Z');
  const round = (status: 'LOCKED' | 'FINAL', startsAt: string): MatchupAnswer => ({
    round: 4,
    availableRounds: [4],
    roundContext: { status, startsAt, endsAt: null },
    matchups: [card()],
    leagueMatchups: [],
  });
  expect(roundUnderWay(round('LOCKED', '2030-01-10T08:00:00Z'), now)).toBe(true);
  expect(roundUnderWay(round('LOCKED', '2030-01-10T10:00:00Z'), now)).toBe(false);
  expect(roundUnderWay(round('FINAL', '2030-01-10T08:00:00Z'), now)).toBe(false);
});

it('names finals', () => {
  expect(bracketName('QF_1_V_4')).toBe('Qualifying final, 1 v 4');
  expect(bracketName('PF_2')).toBe('Preliminary final 2');
  expect(bracketName('GF')).toBe('Grand Final');
  expect(bracketName(null)).toBe('Final');
});

it('says where a player’s game is up to', () => {
  const game = { opponent: 'Carlton', points: null, opponentPoints: null, startsAt: null };
  const line = (over: object) => gameLine({ ...game, ...over } as never, 'Australia/Melbourne');
  expect(line({ state: 'IN_PROGRESS' })).toBe('v Carlton, playing now');
  expect(line({ state: 'FINAL', points: 90, opponentPoints: 80 })).toBe('v Carlton, won 90–80');
  expect(line({ state: 'RESULT_PENDING' })).toBe('v Carlton, full time');
  expect(gameLine({ state: 'BYE' }, 'Australia/Melbourne')).toBe('Bye this round');
});

it('never shows a zero for a player with no stat line', () => {
  const player = {
    playerId: 'p',
    name: 'P',
    position: 'DEF',
    slot: 'DEF',
    slotIndex: 0,
    hasStats: false,
    categories: [{ category: 'goals', shortLabel: 'G', value: 0 }],
  };
  expect(roundStats(player, card().categoryRows)).toBeNull();
  expect(roundStats({ ...player, hasStats: true }, card().categoryRows)?.spoken).toBe('Goals 0');
});
