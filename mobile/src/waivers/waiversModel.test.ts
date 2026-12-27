import {
  bidError,
  budget,
  claimLine,
  nextDecision,
  nextPriority,
  pendingClaims,
  resultLine,
} from './waiversModel';
import type { WaiverClaim, WaiversSnapshot } from './waiversTypes';

const claim = (id: string, over: Partial<WaiverClaim> = {}): WaiverClaim => ({
  id,
  playerId: id,
  priority: 1,
  status: 'PENDING',
  createdAt: '2026-06-01T00:00:00.000Z',
  ...over,
});
const snapshot = (over: Partial<WaiversSnapshot> = {}): WaiversSnapshot => ({
  claims: [],
  roster: { id: 'member-1', playerIds: [] },
  activity: [],
  initialSettings: { waiverSettings: { system: 'PRIORITY' } },
  playersIndex: { p1: { id: 'p1', name: 'Hugo Hatherley' }, p2: { id: 'p2', name: 'Will Stone' } },
  ...over,
});
const faab = (claims: WaiverClaim[], remainingFAAB?: number) =>
  snapshot({ claims, remainingFAAB, initialSettings: { waiverSettings: { system: 'FAAB' } } });

test('lists waiting claims in the order the run takes them', () => {
  const bids = faab(
    [
      claim('low', { bidAmount: 2 }),
      claim('second', { bidAmount: 9, priority: 2 }),
      claim('first', { bidAmount: 9, priority: 1 }),
      claim('done', { bidAmount: 50, status: 'SUCCESSFUL' }),
    ],
    100
  );
  expect(pendingClaims(bids).map((entry) => entry.id)).toEqual(['first', 'second', 'low']);
  expect(nextPriority(bids)).toBe(3);
  expect(nextPriority(snapshot())).toBe(1);
});

test('holds waiting bids against the balance and refuses a bid over what is left', () => {
  const money = budget(faab([claim('a', { bidAmount: 30 })], 100))!;
  expect(money).toMatchObject({ balance: 100, held: 30, left: 70 });
  expect(bidError('70', money)).toBeNull();
  expect(bidError('71', money)).toBe('You can bid up to $70. Your other claims hold $30.');
  expect(bidError('0', money)).toBe('The lowest bid is $1.');
  expect(bidError('2.5', money)).toBe('Enter your bid in whole dollars.');
  expect(bidError('', money)).toBe('Enter your bid in whole dollars.');
});

test('never makes up a balance that did not load', () => {
  expect(budget(faab([]))).toBeNull();
  expect(budget(snapshot())).toBeNull();
});

test('promises a day only when the server gives one', () => {
  const dated = claim('p1', {
    bidAmount: 5,
    dropPlayerId: 'p2',
    settlesAt: '2026-06-16T20:00:00.000Z',
  });
  const { playersIndex } = snapshot();
  expect(claimLine(dated, playersIndex, 'Australia/Melbourne')).toMatch(
    /^Bid \$5\. Drops Will Stone\. Decided Wed,? 17 June?,? 6:00\sam AEST$/
  );
  expect(claimLine(claim('p1'), playersIndex, 'Australia/Melbourne')).toBe(
    'Held over to a later waiver run'
  );
  expect(nextDecision(snapshot({ claims: [claim('p2'), dated] }))).toBe(dated.settlesAt);
  expect(nextDecision(snapshot())).toBeNull();
});

test('says who won and who missed out', () => {
  const { playersIndex } = snapshot();
  const base = { id: 'r', playerId: 'p1', timestamp: '2026-06-16T20:00:00.000Z' };
  expect(
    resultLine(
      { ...base, type: 'waiver-successful', bidAmount: 5, dropPlayerId: 'p2' },
      'Rovers',
      playersIndex
    )
  ).toBe('Rovers won Hugo Hatherley for $5 and dropped Will Stone');
  expect(resultLine({ ...base, type: 'waiver-failed' }, 'You', playersIndex)).toBe(
    'You missed out on Hugo Hatherley'
  );
});
