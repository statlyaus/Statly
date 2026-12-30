import { describe, expect, it } from 'vitest';

import {
  autosubLine,
  categoryMargin,
  closestCategories,
  formatCategoryMargin,
  formatManGamesLine,
  playersLeftLine,
  summarizeManGames,
  statsReadLine,
} from './matchupPlayers';

const player = (state: string, slot = 'MID') => ({ slot, game: { state } });

it('counts the players a team still has, without its interchange', () => {
  expect(
    playersLeftLine([
      player('IN_PROGRESS'),
      player('SCHEDULED'),
      player('SCHEDULED'),
      player('FINAL'),
      player('SCHEDULED', 'INTERCHANGE'),
    ])
  ).toBe('1 playing now, 2 still to play');
  expect(playersLeftLine([player('FINAL'), player('BYE')])).toBe('no players left');
  expect(playersLeftLine([{ slot: 'MID' }])).toBeNull();
});

it('says who an automatic substitution was for', () => {
  expect(autosubLine({ came: 'IN', otherPlayerName: 'Sam Durham' })).toBe('Came in for Sam Durham');
  expect(autosubLine({ came: 'OUT', otherPlayerName: 'Zach Merrett' })).toBe(
    'Did not play, Zach Merrett came in'
  );
});

describe('summarizeManGames and formatManGamesLine', () => {
  const slots18 = { DEF: 5, MID: 7, RUC: 1, FWD: 5, UTIL: 0 };

  it('summarizes scheduled starters before bounce-down and flags byes or empty spots', () => {
    const full = Array.from({ length: 18 }, () => player('SCHEDULED'));
    const fullSummary = summarizeManGames([...full, player('SCHEDULED', 'INTERCHANGE')], slots18);
    expect(fullSummary).toMatchObject({
      scheduledStarters: 18,
      bye: 0,
      empty: 0,
      shortHanded: false,
    });
    expect(formatManGamesLine(fullSummary, 'SCHEDULED')).toBe('18 starters scheduled');

    const shortWithByeAndEmpty = [
      ...Array.from({ length: 15 }, () => player('SCHEDULED')),
      player('BYE'),
      player('BYE'),
    ];
    const shortSummary = summarizeManGames(shortWithByeAndEmpty, slots18);
    expect(shortSummary).toMatchObject({
      scheduledStarters: 15,
      bye: 2,
      empty: 1,
      shortHanded: true,
    });
    expect(formatManGamesLine(shortSummary, 'SCHEDULED')).toBe(
      '15 starters scheduled · 3 bye or empty'
    );
  });

  it('tracks played, playing and remaining starters live while excluding interchange', () => {
    const liveRoster = [
      ...Array.from({ length: 11 }, () => player('FINAL')),
      ...Array.from({ length: 2 }, () => player('IN_PROGRESS')),
      ...Array.from({ length: 5 }, () => player('SCHEDULED')),
      player('IN_PROGRESS', 'INTERCHANGE'),
      player('FINAL', 'INTERCHANGE'),
    ];
    const summary = summarizeManGames(liveRoster, slots18);
    expect(summary).toMatchObject({
      played: 11,
      playing: 2,
      toPlay: 5,
      shortHanded: false,
    });
    expect(formatManGamesLine(summary, 'LIVE')).toBe('11 played · 2 playing · 5 to play');
  });

  it('returns null when games are unknown or the matchup is final', () => {
    const noGames = summarizeManGames([{ slot: 'MID' }]);
    expect(formatManGamesLine(noGames, 'LIVE')).toBeNull();
    expect(formatManGamesLine(noGames, 'SCHEDULED')).toBeNull();

    const finished = summarizeManGames([player('FINAL')], {
      DEF: 0,
      MID: 1,
      RUC: 0,
      FWD: 0,
      UTIL: 0,
    });
    expect(formatManGamesLine(finished, 'FINAL')).toBeNull();
  });
});

describe('category margins and closest categories', () => {
  const rows = [
    {
      category: 'goals',
      label: 'Goals',
      shortLabel: 'G',
      homeValue: 14,
      awayValue: 11,
      direction: 'HIGH_WINS' as const,
      winner: 'home' as const,
    },
    {
      category: 'tackles',
      label: 'Tackles',
      shortLabel: 'T',
      homeValue: 68,
      awayValue: 74,
      direction: 'HIGH_WINS' as const,
      winner: 'away' as const,
    },
    {
      category: 'intercepts',
      label: 'Intercepts',
      shortLabel: 'ITC',
      homeValue: 58,
      awayValue: 58,
      direction: 'HIGH_WINS' as const,
      winner: 'draw' as const,
    },
    {
      category: 'clangers',
      label: 'Clangers',
      shortLabel: 'CG',
      homeValue: 40,
      awayValue: 44,
      direction: 'LOW_WINS' as const,
      winner: 'home' as const,
    },
    {
      category: 'disposalEffPct',
      label: 'Disposal Efficiency %',
      shortLabel: 'DE%',
      homeValue: 75.2,
      awayValue: 75.6,
      direction: 'HIGH_WINS' as const,
      winner: 'away' as const,
    },
  ];

  it('computes favourable signed margins for both HIGH_WINS and LOW_WINS from either side', () => {
    expect(categoryMargin(rows[0]!, 'home')).toBe(3);
    expect(categoryMargin(rows[0]!, 'away')).toBe(-3);
    expect(categoryMargin(rows[3]!, 'home')).toBe(4);
    expect(categoryMargin(rows[3]!, 'away')).toBe(-4);
    expect(formatCategoryMargin(categoryMargin(rows[0]!, 'home'), 'goals')).toBe('+3');
    expect(formatCategoryMargin(categoryMargin(rows[1]!, 'home'), 'tackles')).toBe('−6');
    expect(formatCategoryMargin(categoryMargin(rows[2]!, 'home'), 'intercepts')).toBe('Level');
    expect(formatCategoryMargin(categoryMargin(rows[4]!, 'home'), 'disposalEffPct')).toBe('−0.4%');
    expect(formatCategoryMargin(0.03, 'disposalEffPct')).toBe('+0.03%');
    expect(formatCategoryMargin(null, 'disposalEffPct')).toBe('–');
  });

  it('orders the top 3 closest swing categories by relative margin', () => {
    const closestHome = closestCategories(rows, 'home');
    expect(closestHome.map((item) => [item.shortLabel, item.result, item.formattedMargin])).toEqual(
      [
        ['ITC', 'drawn', 'Level'],
        ['DE%', 'lost', '−0.4%'],
        ['T', 'lost', '−6'],
      ]
    );

    const closestAway = closestCategories(rows, 'away');
    expect(closestAway.map((item) => [item.shortLabel, item.result, item.formattedMargin])).toEqual(
      [
        ['ITC', 'drawn', 'Level'],
        ['DE%', 'won', '+0.4%'],
        ['T', 'won', '+6'],
      ]
    );
  });
});

describe('statsReadLine', () => {
  it('says when the numbers are live, and that final ones follow', () => {
    expect(statsReadLine('Thu 8:05 pm', true)).toBe(
      'Live stats from Thu 8:05 pm, final numbers after each game'
    );
    expect(statsReadLine('Thu 8:05 pm')).toBe('Latest stats in Thu 8:05 pm');
  });
});
