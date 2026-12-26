import { describe, expect, it } from 'vitest';

import { buildDraftRoomSequence } from '@/lib/draftRoomSequencing';
import { mergeSnapshotState } from '@/contexts/draft/draftReducer';
import { normalizeSnapshot } from '@/contexts/draft/draftNormalize';

const PARTICIPANTS = [
  { slot: 1, member: { id: 'm1', userId: 'u1', displayName: 'Alice', teamName: 'Alpha' } },
  { slot: 2, member: { id: 'm2', userId: 'u2', displayName: 'Bob', teamName: 'Bravo' } },
  { slot: 3, member: { id: 'm3', userId: 'u3', displayName: 'Cara', teamName: 'Charlie' } },
];

describe('draftRoomSequencing & snapshot normalization with traded picks', () => {
  it('displays traded owner, via-team label, and updates isUserPick and nextUserPick', () => {
    const ownerships = [
      { round: 1, originalSlot: 1, ownerMemberId: 'm3' },
      { round: 2, originalSlot: 3, ownerMemberId: 'm1' },
    ];

    // Viewing as Slot 1 (Alice / Alpha) at Pick 1: Alpha traded Pick 1 away to Charlie!
    const asAlpha = buildDraftRoomSequence({
      currentPick: 1,
      totalPicks: 9,
      participants: PARTICIPANTS,
      picks: [],
      pickOwnerships: ownerships,
      yourSlot: 1,
      draftType: 'SNAKE',
    });

    expect(asAlpha.current).toMatchObject({
      overall: 1,
      round: 1,
      slot: 1,
      teamName: 'Charlie',
      tradedFromName: 'Alpha',
      isUserPick: false,
    });
    // Alpha's next pick is Pick 4 (Round 2, Slot 3 acquired from Charlie)
    expect(asAlpha.nextUserPick).toMatchObject({
      overall: 4,
      round: 2,
      slot: 3,
      teamName: 'Alpha',
      tradedFromName: 'Charlie',
      isUserPick: true,
    });

    // Viewing as Slot 3 (Cara / Charlie) at Pick 1: it IS Charlie's turn!
    const asCharlie = buildDraftRoomSequence({
      currentPick: 1,
      totalPicks: 9,
      participants: PARTICIPANTS,
      picks: [],
      pickOwnerships: ownerships,
      yourSlot: 3,
      draftType: 'SNAKE',
    });

    expect(asCharlie.current?.isUserPick).toBe(true);
    expect(asCharlie.nextUserPick?.overall).toBe(1);
  });

  it('preserves pickOwnerships across partial snapshots without the field and clears on empty array', () => {
    const baseSnapshot = normalizeSnapshot({
      draft: {
        id: 'd1',
        leagueId: 'l1',
        name: 'Test Draft',
        status: 'SCHEDULED',
        currentPick: 1,
        totalPicks: 9,
        round: 1,
        direction: 'FORWARD',
        pickOwnerships: [{ round: 1, originalSlot: 1, ownerMemberId: 'm3' }],
      } as any,
      participants: [],
      picks: [],
    });

    const initialState: any = {
      draft: baseSnapshot.draft,
      participants: [],
      picks: [],
      availablePlayers: [],
      draftReadiness: null,
      selectedCategories: [],
      categoryDirections: {},
      statSeason: null,
      statSeasons: [],
      watchlistItems: [],
      pendingWatchlistPlayerIds: [],
      liveState: {},
      connection: { status: 'connected' },
      isLoading: false,
      isSaving: false,
      error: null,
      pickFeedback: null,
      startFeedback: null,
    };

    // Snapshot without pickOwnerships (e.g. older worker) preserves existing swaps
    const partialWithoutField = normalizeSnapshot({
      schemaVersion: 1,
      draftId: 'd1',
      leagueId: 'l1',
      revision: 2,
      serverNow: '2026-03-01T00:00:00.000Z',
      state: {
        name: 'Test Draft',
        status: 'SCHEDULED',
        currentPick: 1,
        totalPicks: 9,
        round: 1,
        direction: 'FORWARD',
        clock: {
          status: 'SCHEDULED',
          revision: 2,
          durationSeconds: 120,
          serverNow: '2026-03-01T00:00:00.000Z',
        },
        onClockMemberId: null,
        participants: [],
        picks: [],
      },
    });
    const preserved = mergeSnapshotState(initialState, partialWithoutField);
    expect(preserved.draft?.pickOwnerships).toEqual([
      { round: 1, originalSlot: 1, ownerMemberId: 'm3' },
    ]);

    // Snapshot with explicit empty pickOwnerships clears swaps
    const clearedSnap = normalizeSnapshot({
      schemaVersion: 1,
      draftId: 'd1',
      leagueId: 'l1',
      revision: 3,
      serverNow: '2026-03-01T00:01:00.000Z',
      state: {
        name: 'Test Draft',
        status: 'SCHEDULED',
        currentPick: 1,
        totalPicks: 9,
        round: 1,
        direction: 'FORWARD',
        clock: {
          status: 'SCHEDULED',
          revision: 3,
          durationSeconds: 120,
          serverNow: '2026-03-01T00:01:00.000Z',
        },
        onClockMemberId: null,
        participants: [],
        pickOwnerships: [],
        picks: [],
      },
    });
    const cleared = mergeSnapshotState(preserved, clearedSnap);
    expect(cleared.draft?.pickOwnerships).toEqual([]);
  });
});
