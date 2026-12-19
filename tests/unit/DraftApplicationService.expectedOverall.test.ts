import { DraftDirection, DraftStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { draftRepository } = vi.hoisted(() => ({
  draftRepository: {
    transaction: vi.fn(),
    getDraftAggregate: vi.fn(),
    findPlayer: vi.fn(),
    listPlayerPositions: vi.fn(),
    createPick: vi.fn(),
    removePlayerFromAllDraftQueues: vi.fn(),
    transitionDraftClock: vi.fn(),
    toEventPick: vi.fn(),
    findPickByOverall: vi.fn(),
    // Judged by the database clock; these picks are all in time.
    isPickDeadlinePassed: vi.fn().mockResolvedValue(false),
  },
}));

vi.mock('@/server/draft/repository/DraftRepository', () => ({ draftRepository }));
vi.mock('@/server/rosters/RosterProjectionService', () => ({
  RosterProjectionService: class {
    projectDraftInTx = vi.fn();
  },
}));
vi.mock('@/server/leagues/bloodsuckerAutoFill', () => ({
  closeBloodsuckerWindowAfterDraft: vi.fn(),
}));

import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';

// A two-team snake: member-2 owns picks 2 and 3, the round turn.
function snakeDraft(overrides: Record<string, unknown> = {}) {
  return {
    id: 'draft-1',
    leagueId: 'league-1',
    status: DraftStatus.LIVE,
    currentPick: 3,
    totalPicks: 4,
    round: 2,
    direction: DraftDirection.REVERSE,
    startedAt: new Date('2026-06-07T00:00:00.000Z'),
    completedAt: null,
    pickStartedAt: new Date('2026-06-07T00:04:00.000Z'),
    pickDeadlineAt: new Date('2026-06-07T00:06:00.000Z'),
    pausedRemainingSeconds: null,
    clockDurationSeconds: 120,
    schedulingVersion: 7,
    eventSequence: 0,
    settings: {
      rosterSize: 2,
      benchSize: 0,
      pickSeconds: 120,
      selectedCategories: ['goals'],
      positionLimits: {},
      draftType: 'SNAKE',
    },
    managerUserIds: ['user-1'],
    participants: [
      { memberId: 'member-1', userId: 'user-1', slot: 1, displayName: 'One', role: 'OWNER' },
      { memberId: 'member-2', userId: 'user-2', slot: 2, displayName: 'Two', role: 'MANAGER' },
    ],
    picks: [
      {
        id: 'pick-1',
        overall: 1,
        round: 1,
        slot: 1,
        memberId: 'member-1',
        playerId: 'p-first',
        auto: false,
      },
      {
        id: 'pick-2',
        overall: 2,
        round: 1,
        slot: 2,
        memberId: 'member-2',
        playerId: 'p-auto',
        auto: true,
      },
    ],
    ...overrides,
  };
}

function filledPick(overall: number, playerId: string, auto: boolean) {
  return {
    id: `pick-${overall}`,
    draftId: 'draft-1',
    overall,
    round: 1,
    slot: 2,
    memberId: 'member-2',
    playerId,
    auto,
    madeAt: new Date('2026-06-07T00:03:00.000Z'),
    player: { id: playerId, name: 'A Player', position: 'MID', club: 'Sydney' },
    member: { user: { id: 'user-2', displayName: 'Two', email: 'two@example.com' } },
  };
}

describe('DraftApplicationService.makePick expectedOverall', () => {
  const projectDraftInTx = vi.fn();
  const service = () => new DraftApplicationService({ projectDraftInTx } as never);

  beforeEach(() => {
    vi.clearAllMocks();
    draftRepository.transaction.mockImplementation((work) => work({}));
    draftRepository.findPlayer.mockResolvedValue({
      id: 'p-late',
      name: 'Late Click',
      position: 'MID',
      club: 'Sydney',
      active: true,
    });
    draftRepository.listPlayerPositions.mockResolvedValue([]);
    draftRepository.createPick.mockResolvedValue(filledPick(3, 'p-late', false));
    draftRepository.transitionDraftClock.mockResolvedValue({ count: 1, events: [{ id: 'e-1' }] });
    draftRepository.toEventPick.mockImplementation((pick, overall) => ({ id: pick.id, overall }));
  });

  it('refuses a late click meant for a pick the worker already made for this manager', async () => {
    draftRepository.getDraftAggregate.mockResolvedValue(snakeDraft());

    await expect(
      service().makePick({
        draftId: 'draft-1',
        actorUserId: 'user-2',
        playerId: 'p-late',
        expectedOverall: 2,
      })
    ).rejects.toThrow('conflict:Your pick window closed and the pick was made for you.');
    expect(draftRepository.createPick).not.toHaveBeenCalled();
  });

  it('refuses a pick for a turn another manager has already filled', async () => {
    draftRepository.getDraftAggregate.mockResolvedValue(snakeDraft());

    await expect(
      service().makePick({
        draftId: 'draft-1',
        actorUserId: 'user-2',
        playerId: 'p-late',
        expectedOverall: 1,
      })
    ).rejects.toThrow('conflict:That pick has already been made. The board has moved on.');
    expect(draftRepository.createPick).not.toHaveBeenCalled();
  });

  it('replays the saved pick when the same manager resends the same player for that pick', async () => {
    const draft = snakeDraft();
    draft.picks[1] = { ...draft.picks[1], playerId: 'p-late', auto: false };
    draftRepository.getDraftAggregate.mockResolvedValue(draft);
    draftRepository.findPickByOverall.mockResolvedValue(filledPick(2, 'p-late', false));

    const result = await service().makePick({
      draftId: 'draft-1',
      actorUserId: 'user-2',
      playerId: 'p-late',
      expectedOverall: 2,
    });

    expect(result.data.idempotent).toBe(true);
    expect(result.data.eventPick).toEqual({ id: 'pick-2', overall: 2 });
    expect(result.data.pick?.player.id).toBe('p-late');
    expect(result.currentPick).toBe(3);
    expect(result.publishState).toBe(false);
    expect(draftRepository.createPick).not.toHaveBeenCalled();
    expect(draftRepository.transitionDraftClock).not.toHaveBeenCalled();
  });

  it('replays the final pick of a completed draft without projecting rosters again', async () => {
    const draft = snakeDraft({ status: DraftStatus.COMPLETED, currentPick: 5 });
    draft.picks.push(
      {
        id: 'pick-3',
        overall: 3,
        round: 2,
        slot: 2,
        memberId: 'member-2',
        playerId: 'p-3',
        auto: false,
      },
      {
        id: 'pick-4',
        overall: 4,
        round: 2,
        slot: 1,
        memberId: 'member-1',
        playerId: 'p-4',
        auto: false,
      }
    );
    draftRepository.getDraftAggregate.mockResolvedValue(draft);
    draftRepository.findPickByOverall.mockResolvedValue({
      ...filledPick(4, 'p-4', false),
      memberId: 'member-1',
    });

    const result = await service().makePick({
      draftId: 'draft-1',
      actorUserId: 'user-1',
      playerId: 'p-4',
      expectedOverall: 4,
    });

    expect(result.data.idempotent).toBe(true);
    expect(result.isComplete).toBe(true);
    expect(projectDraftInTx).not.toHaveBeenCalled();
  });

  it('makes the pick when the expected pick is the current one', async () => {
    draftRepository.getDraftAggregate.mockResolvedValue(snakeDraft());

    await service().makePick({
      draftId: 'draft-1',
      actorUserId: 'user-2',
      playerId: 'p-late',
      expectedOverall: 3,
    });

    expect(draftRepository.createPick).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ overall: 3, memberId: 'member-2', playerId: 'p-late' })
    );
  });

  it('keeps the old behaviour for a client that does not name the pick', async () => {
    draftRepository.getDraftAggregate.mockResolvedValue(snakeDraft());

    await service().makePick({ draftId: 'draft-1', actorUserId: 'user-2', playerId: 'p-late' });

    expect(draftRepository.createPick).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ overall: 3, memberId: 'member-2', playerId: 'p-late' })
    );
  });
});
