import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  threads: [] as Record<string, unknown>[],
  members: [] as Record<string, unknown>[],
  deadline: null as Date | null,
}));

/** The few Prisma filters these queries use, so the tests see which rows a filter lets through. */
const matches = vi.hoisted(() => {
  const all = (row: Record<string, unknown>, where: Record<string, unknown>): boolean =>
    Object.entries(where).every(([key, want]) => {
      if (key === 'AND') return (want as Row[]).every((part) => all(row, part));
      if (key === 'OR') return (want as Row[]).some((part) => all(row, part));
      if (want === null || typeof want !== 'object') return row[key] === want;
      if ('in' in want) return (want.in as unknown[]).includes(row[key]);
      return all(row[key] as Row, want as Row);
    });
  return all;
});

vi.mock('@/lib/prisma', () => ({
  prisma: {
    league: {
      findUnique: async ({
        where,
        select,
      }: {
        where: { id: string };
        select: { members: { where: Row } };
      }) => ({
        ownerId: 'user-commissioner',
        activeSeasonId: `${where.id}-2026`,
        categoriesJson: null,
        settings: {
          categoryDirectionsJson: null,
          tradeLimit: 10,
          tradeReviewMode: 'ADMIN',
          tradeDeadline: db.deadline,
          tradeOfferExpiryHours: 48,
          tradeReviewHours: 24,
          tradeVetoThreshold: 3,
          rosterSize: 18,
          benchSize: 4,
        },
        members: db.members.filter((row) => matches(row, select.members.where)),
      }),
    },
    leagueMember: { findMany: async () => db.members },
    leagueTradeThread: {
      findMany: async ({ where }: { where: Row }) =>
        db.threads.filter((row) => matches(row, where)),
      count: async ({ where }: { where: Row }) =>
        db.threads.filter((row) => matches(row, where)).length,
    },
    leagueTradeEvent: {
      aggregate: async () => ({ _count: { _all: 0 }, _max: { createdAt: null } }),
    },
  },
}));
vi.mock('@/server/leagues/bitePending', () => ({ listBiteFrozenMembers: async () => new Map() }));
vi.mock('@/server/leagues/social/socialBlocks', () => ({
  listBlockedMemberIds: async () => new Set(),
}));
vi.mock('@/server/leagues/transactionWindow', () => ({
  getTransactionWindow: async () => ({ open: true }),
}));
vi.mock('@/server/players/playerPoolReadModel', () => ({
  listLatestSeasonStatPlayers: async () => [],
}));

import { loadAuthorizedLeagueTradeCentre } from './tradeReadModel';

const at = new Date('2026-07-21T10:00:00.000Z');

function team(name: string) {
  return {
    id: name,
    userId: `user-${name}`,
    isActive: true,
    status: 'ACTIVE',
    isCoCommissioner: false,
    teamName: name,
    teamLogoUrl: null,
    rosterPlayers: [],
  };
}

/** A trade `first` offered `second`. */
function thread(id: string, status: string, overrides: Row = {}): Row {
  const offer = {
    id: `${id}-offer`,
    sequence: 1,
    proposerMemberId: 'first',
    recipientMemberId: 'second',
    status: 'PROPOSED',
    message: null,
    expiresAt: at,
    reviewMode: 'ADMIN',
    reviewHours: 24,
    vetoThreshold: 3,
    vetoes: [],
    players: [],
    createdAt: at,
    updatedAt: at,
  };
  return {
    id,
    leagueId: 'league',
    seasonId: 'league-2026',
    status,
    version: 0,
    memberOneId: 'first',
    memberTwoId: 'second',
    memberOne: team('first'),
    memberTwo: team('second'),
    currentOfferId: offer.id,
    currentOffer: offer,
    offers: [offer],
    events: [],
    reviewEndsAt: null,
    completedAt: null,
    resolvedAt: null,
    createdAt: at,
    updatedAt: at,
    ...overrides,
  };
}

async function idsSeenBy(viewer: string, tradeId: string): Promise<string[]> {
  const { trades } = await loadAuthorizedLeagueTradeCentre({
    leagueId: 'league',
    userId: `user-${viewer}`,
    tradeId,
  });
  return trades.map(({ id }) => id);
}

describe('one trade from the trade centre', () => {
  beforeEach(() => {
    db.members = ['commissioner', 'first', 'second', 'outside'].map(team);
    db.threads = [];
    db.deadline = null;
  });

  it.each(['OPEN', 'PENDING_ADMIN_REVIEW', 'PENDING_VETO_REVIEW', 'COMPLETED', 'DECLINED'])(
    'answers a trade that is %s alone to both of its teams, whichever list it is in',
    async (status) => {
      db.threads = [thread('wanted', status), thread('other', status)];
      expect(await idsSeenBy('first', 'wanted')).toEqual(['wanted']);
      expect(await idsSeenBy('second', 'wanted')).toEqual(['wanted']);
    }
  );

  it("hides another league's trade and a past season's trade from their own teams", async () => {
    db.threads = [
      thread('elsewhere', 'OPEN', { leagueId: 'rival-league', seasonId: 'rival-league-2026' }),
      thread('last-year', 'COMPLETED', { seasonId: 'league-2025' }),
    ];
    expect(await idsSeenBy('first', 'elsewhere')).toEqual([]);
    expect(await idsSeenBy('first', 'last-year')).toEqual([]);
  });

  it("hides another pair's private offer and settled trade, from the commissioner too", async () => {
    db.threads = [thread('open', 'OPEN'), thread('settled', 'COMPLETED')];
    for (const viewer of ['outside', 'commissioner']) {
      expect(await idsSeenBy(viewer, 'open')).toEqual([]);
      expect(await idsSeenBy(viewer, 'settled')).toEqual([]);
    }
  });

  it('shows a trade in review to a team outside it only when that team has a say', async () => {
    db.threads = [thread('admin', 'PENDING_ADMIN_REVIEW'), thread('veto', 'PENDING_VETO_REVIEW')];
    expect(await idsSeenBy('outside', 'admin')).toEqual([]);
    expect(await idsSeenBy('commissioner', 'admin')).toEqual(['admin']);
    expect(await idsSeenBy('outside', 'veto')).toEqual(['veto']);
  });

  it('still answers the asked view when no trade is named', async () => {
    db.threads = [thread('open', 'OPEN'), thread('settled', 'COMPLETED')];
    const { trades } = await loadAuthorizedLeagueTradeCentre({
      leagueId: 'league',
      userId: 'user-first',
      view: 'history',
    });
    expect(trades.map(({ id }) => id)).toEqual(['settled']);
  });

  it('offers nothing the service would refuse once the trade deadline is past', async () => {
    db.threads = [thread('open', 'OPEN'), thread('admin', 'PENDING_ADMIN_REVIEW')];
    const actionsFor = async (viewer: string, tradeId: string) =>
      (
        await loadAuthorizedLeagueTradeCentre({
          leagueId: 'league',
          userId: `user-${viewer}`,
          tradeId,
        })
      ).trades[0].allowedActions;

    db.deadline = new Date(Date.now() + 60_000);
    expect(await actionsFor('second', 'open')).toEqual(['accept', 'decline', 'counter']);
    expect(await actionsFor('commissioner', 'admin')).toEqual(['approve', 'reject']);
    db.deadline = new Date(Date.now() - 60_000);
    expect(await actionsFor('second', 'open')).toEqual(['decline']);
    expect(await actionsFor('commissioner', 'admin')).toEqual(['reject']);
  });

  it('refuses someone outside the league before looking for the trade', async () => {
    db.threads = [thread('veto', 'PENDING_VETO_REVIEW')];
    await expect(idsSeenBy('stranger', 'veto')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
