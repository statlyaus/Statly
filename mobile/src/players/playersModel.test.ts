import { formatMatchStat, formatStat, matchStat, rowColumns, statusLine } from './playersModel';
import type { PlayerMatch, StatColumn } from './playersTypes';

const column = (key: StatColumn['key'], format: StatColumn['format'] = 'number'): StatColumn => ({
  key,
  label: key,
  shortLabel: key,
  format,
  direction: 'HIGH_WINS',
});
const match: PlayerMatch = {
  season: 2026,
  round: 4,
  opponent: 'Carlton',
  matchDate: null,
  venue: null,
  stats: {
    goals: 2,
    inside_50s: 5,
    contested_possessions: 11,
    one_percenters: 3,
    disposal_efficiency: 71.4,
    time_on_ground_percentage: 82,
  },
};

test('reads each category from the match log under its import name', () => {
  expect(matchStat(match, 'goals')).toBe(2);
  expect(matchStat(match, 'inside50s')).toBe(5);
  expect(matchStat(match, 'contestedPossessions')).toBe(11);
  expect(matchStat(match, 'onePercenters')).toBe(3);
  expect(formatMatchStat(match, column('disposalEffPct', 'percentage'))).toBe('71%');
  expect(matchStat(match, 'timeOnGroundPct')).toBe(82);
  expect(formatMatchStat(match, column('metresGained'))).toBe('–');
});

test('shows a stat nobody recorded as a dash, never as zero', () => {
  expect(formatStat(null, column('goals'))).toBe('–');
  expect(formatStat(0, column('goals'))).toBe('0.0');
  expect(formatStat(1234.56, column('metresGained'))).toBe('1,234.6');
});

test('puts the stat the list is sorted by first', () => {
  const columns = (['goals', 'tackles', 'marks', 'kicks', 'intercepts'] as const).map((key) =>
    column(key)
  );
  expect(rowColumns(columns, 'intercepts').map((entry) => entry.key)).toEqual([
    'intercepts',
    'goals',
    'tackles',
    'marks',
  ]);
  expect(rowColumns(columns, 'value').map((entry) => entry.key)).toEqual([
    'goals',
    'tackles',
    'marks',
    'kicks',
  ]);
});

test('gives the end of a waiver hold in the league’s own time', () => {
  expect(
    statusLine({ kind: 'waivers', decidedAt: '2026-10-03T19:00:00.000Z' }, 'Australia/Perth')
  ).toMatch(/^On waivers until Sun,? 4 Oct,? 3:00\sam AWST$/);
});
