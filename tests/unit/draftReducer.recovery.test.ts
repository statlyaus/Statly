import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reducer } from '@/contexts/draft/draftReducer';
import { normalizeCommandPick, normalizeSnapshot } from '@/contexts/draft/draftNormalize';
import type { DraftState } from '@/contexts/draft/draftTypes';

const NOW = Date.parse('2026-12-12T00:00:00.000Z');

function makeState(overrides: Partial<DraftState> = {}): DraftState {
  return {
    draft: null,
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
    connection: { status: 'disconnected' },
    isLoading: false,
    isSaving: false,
    error: null,
    pickFeedback: null,
    startFeedback: null,
    ...overrides,
  };
}

const rawPick = (playerId: string, overall = 1) => ({
  id: `pick-${playerId}`,
  overall,
  round: 1,
  slot: overall,
  player: { id: playerId, name: playerId, position: 'MID', club: 'Sydney' },
  member: { id: 'member-1', userId: 'user-1', displayName: 'Tester' },
  auto: false,
  madeAt: '2026-12-12T00:00:00.000Z',
});

describe('draft reducer recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it('keeps a pending resync when a database snapshot carries no picks', () => {
    const state = makeState({ connection: { status: 'reconnecting', needsResync: true } });
    // The draft read (GET /drafts/:id) has no picks key, so it cannot prove the board is whole.
    const next = reducer(state, {
      type: 'SET_SNAPSHOT',
      snapshot: normalizeSnapshot({ id: 'draft-1', status: 'LIVE', participants: [] } as any),
    });

    expect(next.connection.needsResync).toBe(true);
  });

  it('clears a pending resync once a snapshot carries the pick set', () => {
    const state = makeState({ connection: { status: 'reconnecting', needsResync: true } });
    const next = reducer(state, {
      type: 'SET_SNAPSHOT',
      snapshot: normalizeSnapshot({ draft: null, participants: [], picks: [] }),
    });

    expect(next.connection.needsResync).toBe(false);
  });

  it('clears submitting feedback on a confirm timeout only for the same player', () => {
    const submitting = makeState({
      pickFeedback: { status: 'submitting', playerId: 'player-1' },
    });
    expect(
      reducer(submitting, { type: 'PICK_CONFIRM_TIMEOUT', playerId: 'player-1' }).pickFeedback
    ).toBeNull();
    expect(
      reducer(submitting, { type: 'PICK_CONFIRM_TIMEOUT', playerId: 'player-2' }).pickFeedback
    ).toEqual({ status: 'submitting', playerId: 'player-1' });
  });

  it('keeps a later failure banner when an earlier confirm timeout fires', () => {
    const failed = makeState({
      pickFeedback: {
        status: 'failed',
        playerId: 'player-1',
        message: 'That player was just drafted by someone else.',
        recovery: 'choose-another',
      },
    });

    const next = reducer(failed, { type: 'PICK_CONFIRM_TIMEOUT', playerId: 'player-1' });

    expect(next).toBe(failed);
  });

  it('settles the feedback of a pick that a persisted read shows as made', () => {
    const state = makeState({
      pickFeedback: {
        status: 'failed',
        playerId: 'player-1',
        message: 'We could not confirm whether your pick was saved. Refresh the room to check.',
        recovery: 'refresh',
      },
    });
    const pick = normalizeCommandPick(rawPick('player-1'), []);
    if (!pick) throw new Error('fixture pick did not normalize');

    const next = reducer(state, { type: 'SET_PERSISTED_PICKS', picks: [pick] });

    expect(next.pickFeedback).toBeNull();
  });

  it('records a v2 commit as a persisted sync so a v2-only room is not stale after a drop', () => {
    const state = makeState({ connection: { status: 'disconnected' } });
    const next = reducer(state, {
      type: 'APPLY_V2_COMMIT',
      deltas: [],
      throughSequence: 4,
      draftId: 'draft-1',
      generation: 1,
    });

    expect(next.connection.lastPersistedSyncAt).toBe(NOW);
  });
});
