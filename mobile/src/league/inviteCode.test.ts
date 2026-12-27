import { normalizeInviteCode } from './inviteCode';

it.each([
  ['abcd1234', 'ABCD1234'],
  [' ab-cd 12 34 ', 'ABCD1234'],
  ['https://fantasy.statly.com.au/leagues/join?code=abcd1234&x=1', 'ABCD1234'],
  ['ABCD12345678', 'ABCD1234'],
])('reads the code out of %s', (typed, code) => {
  expect(normalizeInviteCode(typed)).toBe(code);
});
