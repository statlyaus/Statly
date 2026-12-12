import { DraftStatus, Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Draft.totalPicks is written when the draft room is created, but teams keep joining and leaving
// until the start. The start recomputes it from the order it will run, so a draft created at four
// teams and started at eight runs every round, and refuses an order that no longer matches the
// league or a pool with nothing to draft.

const { draftRepository } = vi.hoisted(() => ({
  draftRepository: {
    transaction: vi.fn(),
    findDraftLeagueId: vi.fn(),
    getDraftAggregate: vi.fn(),
    updateDraftLobbyState: vi.fn(),
    transitionDraftClock: vi.fn(),
  },
}));

vi.mock('@/server/draft/repository/DraftRepository', () => ({ draftRepository }));
vi.mock('@/server/rosters/RosterProjectionService', () => ({
  RosterProjectionService: class {},
}));

import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';

// 7 on the field plus 1 on the bench: 8 picks per team.
const POSITION_LIMITS = { DEF: 2, MID: 2, RUC: 1, FWD: 2, BENCH: 1 };
const ROSTER_SPOTS = 8;

const memberIds = (count: number) => Array.from({ length: count }, (_, i) => `member-${i + 1}`);

function aggregate(orderMemberIds: string[], totalPicks: number) {
  return {
    id: 'draft-1',
    leagueId: 'league-1',
    status: DraftStatus.SCHEDULED,
    currentPick: 1,
    totalPicks,
    schedulingVersion: 0,
    settings: { pickSeconds: 60, positionLimits: POSITION_LIMITS },
    participants: orderMemberIds.map((memberId, index) => ({
      memberId,
      userId: `user-${memberId}`,
      slot: index + 1,
    })),
    managerUserIds: ['user-member-1'],
    picks: [],
  };
}

function txFor(input: {
  activeMemberIds: string[];
  activePlayers?: number;
  leagueFormat?: string;
  bloodsuckerMemberId?: string | null;
}) {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    draftOrder: { count: vi.fn().mockResolvedValue(0) },
    player: { count: vi.fn().mockResolvedValue(input.activePlayers ?? 500) },
    league: {
      findUnique: vi.fn().mockResolvedValue({
        settings: {
          leagueFormat: input.leagueFormat ?? 'STANDARD',
          bloodsuckerMemberId: input.bloodsuckerMemberId ?? null,
        },
        members: input.activeMemberIds.map((id) => ({ id, isActive: true, status: 'ACTIVE' })),
      }),
    },
  };
}

function start() {
  return new DraftApplicationService().startDraft({ draftId: 'draft-1' });
}

function writtenTotalPicks(): number | undefined {
  return draftRepository.transitionDraftClock.mock.calls[0]?.[1].totalPicks;
}

describe('the pick total at draft start', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    draftRepository.findDraftLeagueId.mockResolvedValue('league-1');
    draftRepository.updateDraftLobbyState.mockResolvedValue({ count: 1 });
    draftRepository.transitionDraftClock.mockImplementation(async () => ({
      count: 1,
      schedulingVersion: 1,
      events: [{ id: 'event-1' }],
    }));
  });

  it('recomputes the total for eight teams when the draft was created at four', async () => {
    const tx = txFor({ activeMemberIds: memberIds(8) });
    draftRepository.transaction.mockImplementation((work) => work(tx));
    draftRepository.getDraftAggregate.mockResolvedValue(aggregate(memberIds(8), 4 * ROSTER_SPOTS));

    await start();

    expect(writtenTotalPicks()).toBe(8 * ROSTER_SPOTS);
  });

  it('shrinks the total when a team left before the start', async () => {
    const tx = txFor({ activeMemberIds: memberIds(5) });
    draftRepository.transaction.mockImplementation((work) => work(tx));
    draftRepository.getDraftAggregate.mockResolvedValue(aggregate(memberIds(5), 6 * ROSTER_SPOTS));

    await start();

    expect(writtenTotalPicks()).toBe(5 * ROSTER_SPOTS);
  });

  it('leaves the Bloodsucker, who never drafts, out of the pick total', async () => {
    const tx = txFor({
      activeMemberIds: memberIds(8),
      leagueFormat: 'BLOODSUCKER',
      bloodsuckerMemberId: 'member-8',
    });
    draftRepository.transaction.mockImplementation((work) => work(tx));
    draftRepository.getDraftAggregate.mockResolvedValue(aggregate(memberIds(7), 4 * ROSTER_SPOTS));

    await start();

    expect(writtenTotalPicks()).toBe(7 * ROSTER_SPOTS);
  });

  it('locks the league before reading the draft, in a transaction that sees committed joins', async () => {
    const tx = txFor({ activeMemberIds: memberIds(4) });
    draftRepository.transaction.mockImplementation((work) => work(tx));
    draftRepository.getDraftAggregate.mockResolvedValue(aggregate(memberIds(4), 4 * ROSTER_SPOTS));

    await start();

    expect(draftRepository.transaction).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      })
    );
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      draftRepository.getDraftAggregate.mock.invocationCallOrder[0]
    );
  });

  it.each([
    ['a team joined after the order was written', memberIds(5), memberIds(4)],
    ['a team in the order has left', memberIds(4), memberIds(5)],
    ['the same count holds different teams', memberIds(4), [...memberIds(3), 'member-left']],
  ])('refuses to start when %s', async (_label, activeMemberIds, orderMemberIds) => {
    const tx = txFor({ activeMemberIds });
    draftRepository.transaction.mockImplementation((work) => work(tx));
    draftRepository.getDraftAggregate.mockResolvedValue(
      aggregate(orderMemberIds, orderMemberIds.length * ROSTER_SPOTS)
    );

    await expect(start()).rejects.toThrow('bad_request:The draft order is out of date.');
    expect(draftRepository.transitionDraftClock).not.toHaveBeenCalled();
  });

  it('refuses to start with no active players to draft', async () => {
    const tx = txFor({ activeMemberIds: memberIds(4), activePlayers: 0 });
    draftRepository.transaction.mockImplementation((work) => work(tx));
    draftRepository.getDraftAggregate.mockResolvedValue(aggregate(memberIds(4), 4 * ROSTER_SPOTS));

    await expect(start()).rejects.toThrow('bad_request:There are no players to draft yet.');
    expect(draftRepository.transitionDraftClock).not.toHaveBeenCalled();
  });

  it('still starts when the pool is smaller than the rosters, capping the total at the pool', async () => {
    const tx = txFor({ activeMemberIds: memberIds(4), activePlayers: 20 });
    draftRepository.transaction.mockImplementation((work) => work(tx));
    draftRepository.getDraftAggregate.mockResolvedValue(aggregate(memberIds(4), 4 * ROSTER_SPOTS));

    await start();

    expect(writtenTotalPicks()).toBe(20);
  });

  it('refuses a missing draft before locking anything', async () => {
    draftRepository.findDraftLeagueId.mockResolvedValue(null);
    const tx = txFor({ activeMemberIds: memberIds(4) });
    draftRepository.transaction.mockImplementation((work) => work(tx));

    await expect(start()).rejects.toThrow('not_found:Draft not found');
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });
});
