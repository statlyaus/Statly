import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ playerFindMany: vi.fn() }));

vi.mock('@/lib/prisma', () => ({ prisma: { player: { findMany: mocks.playerFindMany } } }));

import { describeMoveNotices } from './moveNotices';

type Row = Parameters<typeof describeMoveNotices>[0][number];
type TradeEvent = NonNullable<Row['tradeEvent']>;

function tradeRow(event: Partial<TradeEvent>, thread: Partial<TradeEvent['thread']> = {}): Row {
  return {
    id: 'notice',
    leagueId: 'league 1',
    recipientMemberId: 'me',
    waiverClaim: null,
    tradeEvent: {
      eventType: 'PROPOSED',
      previousStatus: null,
      nextStatus: 'OPEN',
      actorMemberId: 'them',
      thread: {
        id: 'trade-1',
        status: 'OPEN',
        memberOne: { id: 'them', teamName: 'Pies' },
        memberTwo: { id: 'me', teamName: 'Cats' },
        currentOffer: { recipientMemberId: 'me' },
        ...thread,
      },
      ...event,
    },
  };
}

const waiverRow = (waiverClaim: NonNullable<Row['waiverClaim']>): Row => ({
  id: 'notice',
  leagueId: 'league 1',
  recipientMemberId: 'me',
  tradeEvent: null,
  waiverClaim,
});

const describeOne = async (row: Row) => (await describeMoveNotices([row])).get('notice');

describe('describeMoveNotices', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.playerFindMany.mockResolvedValue([{ id: 'nick', name: 'Nick Daicos' }]);
  });

  it.each<[Partial<TradeEvent>, string]>([
    [{ eventType: 'DECLINED' }, 'Pies declined your trade offer'],
    [{ eventType: 'WITHDRAWN' }, 'Pies withdrew their trade offer'],
    [{ eventType: 'REJECTED' }, 'The commissioner rejected your trade with Pies'],
    [{ eventType: 'VETOED' }, 'The league vetoed your trade with Pies'],
    [{ eventType: 'EXPIRED' }, 'The trade offer between you and Pies expired'],
    [{ eventType: 'INVALIDATED' }, 'Your trade with Pies can no longer go ahead'],
    [
      { eventType: 'ACCEPTED', nextStatus: 'PENDING_VETO_REVIEW' },
      'Pies accepted your trade. The other coaches can vote to veto it',
    ],
    [
      { eventType: 'COMPLETED', previousStatus: 'PENDING_VETO_REVIEW', actorMemberId: null },
      'Your trade with Pies went through. The players have swapped teams',
    ],
  ])('says what happened to the trade: %o', async (event, title) => {
    expect(await describeOne(tradeRow(event))).toMatchObject({ title });
  });

  it.each([
    ['OPEN', 'me', 'inbox'],
    ['OPEN', 'them', 'sent'],
    ['PENDING_VETO_REVIEW', 'me', 'review'],
    ['COMPLETED', 'me', 'history'],
  ] as const)('opens a %s trade offered to %s in %s', async (status, recipientMemberId, view) => {
    const row = tradeRow({}, { status, currentOffer: { recipientMemberId } });
    expect(await describeOne(row)).toMatchObject({
      href: `/leagues/league%201?tab=trades&tradeView=${view}&tradeId=trade-1`,
    });
  });

  it.each([
    ['PENDING_ADMIN_REVIEW', 'Pies and Cats agreed to a trade. It needs your decision', 'review'],
    ['REJECTED', 'The trade between Pies and Cats no longer needs your decision', 'history'],
  ] as const)('tells a commissioner outside a %s trade: %s', async (status, title, view) => {
    const row = tradeRow(
      { eventType: 'ACCEPTED', nextStatus: 'PENDING_ADMIN_REVIEW' },
      { status, currentOffer: { recipientMemberId: 'me' } }
    );
    expect(await describeOne({ ...row, recipientMemberId: 'commissioner' })).toEqual({
      title,
      href: `/leagues/league%201?tab=trades&tradeView=${view}&tradeId=trade-1`,
    });
  });

  it('says how a waiver claim ended, with the reason when it missed', async () => {
    const href = '/leagues/league%201?tab=waivers';
    expect(
      await describeOne(waiverRow({ status: 'PROCESSED', details: { playerId: 'nick' } }))
    ).toEqual({ title: 'You won Nick Daicos on waivers', href });
    expect(
      await describeOne(
        waiverRow({
          status: 'REJECTED',
          details: { playerId: 'nick', failureReason: 'Insufficient FAAB' },
        })
      )
    ).toEqual({ title: 'Your waiver claim for Nick Daicos missed: Insufficient FAAB', href });
    expect(
      await describeOne(waiverRow({ status: 'REJECTED', details: { playerId: 'gone' } }))
    ).toEqual({ title: 'Your waiver claim for a player missed', href });
  });
});
