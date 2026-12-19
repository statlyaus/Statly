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

// A two-team linear draft on pick 5, member-1's turn, where member-1 already holds picks 1 and 3.
// Each team has one midfield spot, one forward spot and one bench spot.
function linearDraft() {
  return {
    id: 'draft-1',
    leagueId: 'league-1',
    status: DraftStatus.LIVE,
    currentPick: 5,
    totalPicks: 6,
    round: 3,
    direction: DraftDirection.FORWARD,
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
      benchSize: 1,
      pickSeconds: 120,
      selectedCategories: ['goals'],
      positionLimits: { DEF: 0, MID: 1, RUC: 0, FWD: 1, BENCH: 1 },
      draftType: 'LINEAR',
    },
    managerUserIds: ['user-1'],
    participants: [
      { memberId: 'member-1', userId: 'user-1', slot: 1, displayName: 'One', role: 'OWNER' },
      { memberId: 'member-2', userId: 'user-2', slot: 2, displayName: 'Two', role: 'MANAGER' },
    ],
    picks: [1, 2, 3, 4].map((overall) => ({
      id: `pick-${overall}`,
      overall,
      round: Math.ceil(overall / 2),
      slot: overall % 2 === 1 ? 1 : 2,
      memberId: overall % 2 === 1 ? 'member-1' : 'member-2',
      playerId: `p-${overall}`,
      auto: false,
    })),
  };
}

function savedPick(playerId: string, position: string) {
  return {
    id: 'pick-5',
    draftId: 'draft-1',
    overall: 5,
    round: 3,
    slot: 1,
    memberId: 'member-1',
    playerId,
    auto: false,
    madeAt: new Date('2026-06-07T00:05:00.000Z'),
    player: { id: playerId, name: 'A Player', position, club: 'Sydney' },
    member: { user: { id: 'user-1', displayName: 'One', email: 'one@example.com' } },
  };
}

describe('DraftApplicationService.makePick roster fit', () => {
  const service = () => new DraftApplicationService({ projectDraftInTx: vi.fn() } as never);

  const pick = (playerId: string, position: string, draftedPositions: string[]) => {
    draftRepository.findPlayer.mockResolvedValue({
      id: playerId,
      name: 'A Player',
      position,
      club: 'Sydney',
      active: true,
    });
    draftRepository.listPlayerPositions.mockResolvedValue(draftedPositions);
    draftRepository.createPick.mockResolvedValue(savedPick(playerId, position));
    return service().makePick({
      draftId: 'draft-1',
      actorUserId: 'user-1',
      playerId,
      expectedOverall: 5,
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    draftRepository.transaction.mockImplementation((work) => work({}));
    draftRepository.getDraftAggregate.mockResolvedValue(linearDraft());
    draftRepository.transitionDraftClock.mockResolvedValue({ count: 1, events: [{ id: 'e-1' }] });
    draftRepository.toEventPick.mockImplementation((saved, overall) => ({ id: saved.id, overall }));
  });

  it("checks the acting team's own drafted players", async () => {
    await pick('p-mid', 'MID', ['FWD', 'DEF']);

    expect(draftRepository.listPlayerPositions).toHaveBeenCalledWith({}, ['p-1', 'p-3']);
  });

  it('allows a pick into a full position while the bench has room', async () => {
    await pick('p-mid', 'MID', ['MID', 'FWD']);

    expect(draftRepository.createPick).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ overall: 5, memberId: 'member-1', playerId: 'p-mid' })
    );
  });

  it('refuses a pick when the position and the bench are both full', async () => {
    await expect(pick('p-mid', 'MID', ['MID', 'RUC'])).rejects.toThrow(
      'bad_request:No open roster spot for a midfield player'
    );
    expect(draftRepository.createPick).not.toHaveBeenCalled();
  });

  it('names both positions when a dual-position player fits neither', async () => {
    await expect(pick('p-dual', 'MID/RUC', ['MID', 'RUC'])).rejects.toThrow(
      'bad_request:No open roster spot for a midfield or ruck player'
    );
  });

  it('allows a dual-position player who fits either spot', async () => {
    // MID and bench are taken; the forward spot is still open, and the player is MID/FWD.
    await pick('p-dual', 'MID/FWD', ['MID', 'RUC']);

    expect(draftRepository.createPick).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ playerId: 'p-dual' })
    );
  });

  it('still replays a resent pick before checking roster fit', async () => {
    const draft = linearDraft();
    draft.currentPick = 6;
    draft.picks.push({
      id: 'pick-5',
      overall: 5,
      round: 3,
      slot: 1,
      memberId: 'member-1',
      playerId: 'p-mid',
      auto: false,
    });
    draftRepository.getDraftAggregate.mockResolvedValue(draft);
    draftRepository.findPickByOverall.mockResolvedValue(savedPick('p-mid', 'MID'));

    const result = await pick('p-mid', 'MID', ['MID', 'RUC', 'MID']);

    expect(result.data.idempotent).toBe(true);
    expect(draftRepository.listPlayerPositions).not.toHaveBeenCalled();
    expect(draftRepository.createPick).not.toHaveBeenCalled();
  });
});
