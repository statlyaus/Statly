import { expect, it } from 'vitest';

import { autosubLine, playersLeftLine } from './matchupPlayers';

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
