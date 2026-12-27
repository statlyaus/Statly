import {
  counterDraft,
  draftAround,
  draftProblem,
  joinNames,
  sidesLine,
  tradeOutcome,
  tradeSides,
  tradeState,
  tradeTitle,
} from './tradesModel';
import type { Trade, TradeTeam } from './tradesTypes';

const player = (id: string, fromMemberId: string, toMemberId: string) => ({
  id,
  name: `Player ${id}`,
  club: 'Carlton',
  position: 'MID',
  fromMemberId,
  toMemberId,
});
const trade = (over: Partial<Trade> = {}, offer: Partial<Trade['currentOffer']> = {}): Trade => ({
  id: 'trade-1',
  status: 'PENDING',
  version: 1,
  memberOne: { memberId: 'rival', teamName: 'Rovers', teamLogoUrl: null },
  memberTwo: { memberId: 'me', teamName: 'Rockers', teamLogoUrl: null },
  currentOffer: {
    id: 'offer-1',
    sequence: 1,
    proposerMemberId: 'rival',
    recipientMemberId: 'me',
    status: 'PENDING',
    message: null,
    expiresAt: '2026-10-03T09:30:00.000Z',
    reviewMode: 'none',
    reviewEndsAt: null,
    vetoThreshold: 3,
    vetoCount: 0,
    players: [player('a', 'rival', 'me'), player('b', 'me', 'rival'), player('c', 'me', 'rival')],
    createdAt: '2026-10-02T00:00:00.000Z',
    ...offer,
  },
  offerHistory: [],
  events: [],
  resolvedAt: null,
  updatedAt: '2026-10-02T00:00:00.000Z',
  allowedActions: [],
  heldReason: null,
  ...over,
});

test('puts both sides in your own words, whoever made the offer', () => {
  const offer = trade();
  expect(sidesLine(tradeSides(offer, offer.currentOffer, 'me'))).toBe(
    'You get Player a. You give Player b and Player c.'
  );
  expect(sidesLine(tradeSides(offer, offer.currentOffer, 'rival'))).toBe(
    'You get Player b and Player c. You give Player a.'
  );
  // A commissioner looking on is on neither side.
  expect(sidesLine(tradeSides(offer, offer.currentOffer, 'commissioner'))).toBe(
    'Rovers gives Player a. Rockers gives Player b and Player c.'
  );
  expect(tradeTitle(offer, 'me')).toBe('Offer from Rovers');
  expect(tradeTitle(offer, 'rival')).toBe('Offer to Rockers');
  expect(tradeTitle(offer, 'commissioner')).toBe('Rovers and Rockers');
});

test('says who the offer waits on and when it expires, in league time', () => {
  expect(tradeState(trade(), 'me', 'Australia/Melbourne')).toMatch(
    /^Waiting on you\. Expires Sat,? 3 Oct,? 7:30\spm AEST\.$/
  );
  expect(tradeState(trade(), 'rival', 'Australia/Melbourne')).toMatch(/^Waiting on Rockers\./);
  expect(
    tradeState(
      trade(
        { status: 'ACCEPTED_PENDING_REVIEW' },
        { reviewMode: 'veto', reviewEndsAt: '2026-10-04T09:30:00.000Z', vetoCount: 1 }
      ),
      'me',
      'Australia/Melbourne'
    )
  ).toMatch(/1 of 3 vetoes so far\.$/);
});

test('reports what the server did, not what was asked', () => {
  expect(tradeOutcome('accept', 'COMPLETED')).toBe('Trade accepted. The players have swapped.');
  expect(tradeOutcome('accept', 'EXPIRED')).toBe('This offer had expired, so it was closed.');
  expect(tradeOutcome('accept', 'PENDING_ADMIN_REVIEW')).toMatch(/commissioner/);
  expect(tradeOutcome('accept', 'SOMETHING_NEW')).toBe('Saved.');
});

test('a counter starts from the same players, seen from your side', () => {
  expect(counterDraft(trade(), 'me')).toEqual({ sending: ['b', 'c'], receiving: ['a'] });
});

test('starts an offer around a player from either team', () => {
  const team = (memberId: string, id: string): TradeTeam => ({
    memberId,
    teamName: memberId,
    teamLogoUrl: null,
    isViewer: memberId === 'me',
    isCommissioner: false,
    players: [{ id, name: id, club: 'Carlton', position: 'MID' }],
  });
  const league = { teams: [team('me', 'mine'), team('rival', 'theirs'), team('third', 'other')] };
  expect(draftAround('theirs', league, 'rival')).toEqual({ sending: [], receiving: ['theirs'] });
  expect(draftAround('mine', league, 'rival')).toEqual({ sending: ['mine'], receiving: [] });
  expect(draftAround('other', league, 'rival')).toEqual({ sending: [], receiving: [] });
});

test('needs a player each way', () => {
  expect(draftProblem({ sending: [], receiving: ['a'] })).toBe('Pick at least one player to give.');
  expect(draftProblem({ sending: ['b'], receiving: [] })).toBe('Pick at least one player to get.');
  expect(draftProblem({ sending: ['b'], receiving: ['a'] })).toBeNull();
  expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
});
