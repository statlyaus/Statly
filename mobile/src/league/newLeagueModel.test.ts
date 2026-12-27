import { createLeagueRequest, draftStart, leagueNameError, zoneCity } from './newLeagueModel';

describe('draftStart', () => {
  const wednesday = new Date(2026, 5, 17, 21, 30);

  it('sets tomorrow at 7 pm and the next Saturday at 2 pm on the device clock', () => {
    expect(draftStart('later', wednesday)).toBeNull();
    expect(draftStart('tomorrow', wednesday)).toEqual(new Date(2026, 5, 18, 19));
    expect(draftStart('saturday', wednesday)).toEqual(new Date(2026, 5, 20, 14));
  });

  it('means a week from now when today is Saturday', () => {
    expect(draftStart('saturday', new Date(2026, 5, 20, 9))).toEqual(new Date(2026, 5, 27, 14));
  });

  it('crosses a month end', () => {
    expect(draftStart('tomorrow', new Date(2026, 5, 30, 9))).toEqual(new Date(2026, 6, 1, 19));
  });
});

it('sends the website defaults with the answers', () => {
  const request = createLeagueRequest(
    { name: '  Pub league ', teams: 10, draft: 'later', timeZone: 'Australia/Perth' },
    new Date()
  );
  expect(request).toMatchObject({
    name: 'Pub league',
    maxTeams: 10,
    type: 'private',
    timeZone: 'Australia/Perth',
    draftType: 'snake',
    pickOrder: 'random',
  });
  expect(request.categories).toHaveLength(9);
  expect(request.draftDate).toBeUndefined();
});

it('says what a league name needs', () => {
  expect(leagueNameError(' ')).toBe('Enter a league name.');
  expect(leagueNameError('ab')).toBe('Use 3 to 50 characters.');
  expect(leagueNameError('Pub league')).toBeNull();
});

it('names the city in a time zone', () => {
  expect(zoneCity('Australia/Broken_Hill')).toBe('Broken Hill');
  expect(zoneCity('UTC')).toBe('UTC');
});
